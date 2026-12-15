-- Stage 9 (v2): exam engine integrity under concurrency.
-- * Learners could PATCH their own in-progress attempt over the API: auto_score, flags (erase proctor evidence),
--   identity_check, started_at (extend time), paper_id. Only answers / scratchpad / last_saved_at are theirs,
--   and only until the attempt's end (+90 s slack, the same rule as lib/exam/time.ts canStillWrite).
-- * Proctoring flags were appended read-modify-write: two events at once lost one. Now one atomic append.
-- * Submit (manual vs auto vs proctor terminate) raced: both could pass the status check. Now one atomic claim.
-- * Hall-ticket numbers were "count + 1": two learners registering together got the same number. Now a counter.

create or replace function lms.exam_attempt_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_exam record; v_end timestamptz;
begin
  if lms.is_trusted_caller() or lms.is_staff() then return new; end if;
  if old.status <> 'in_progress' then raise exception 'Attempt is %', old.status using errcode = '42501'; end if;
  select * into v_exam from public.exams where id = old.exam_id;
  v_end := least(old.started_at + make_interval(mins => v_exam.duration_minutes), v_exam.ends_at + make_interval(mins => coalesce(v_exam.grace_minutes, 0)));
  if now() > v_end + interval '90 seconds' then raise exception 'Time is over' using errcode = '42501'; end if;
  -- Everything except the learner's own work stays as it was.
  new.id := old.id; new.exam_id := old.exam_id; new.student_id := old.student_id; new.paper_id := old.paper_id;
  new.started_at := old.started_at; new.submitted_at := old.submitted_at; new.status := old.status;
  new.flags := old.flags; new.identity_check := old.identity_check; new.device_info := old.device_info; new.ip := old.ip;
  new.proctoring_session_id := old.proctoring_session_id; new.auto_score := old.auto_score; new.created_at := old.created_at;
  return new;
end $$;
drop trigger if exists exam_attempt_guard on public.exam_attempts;
create trigger exam_attempt_guard before update on public.exam_attempts for each row execute function lms.exam_attempt_guard();

-- Atomic flag append on the attempt and its proctoring session; returns the attempt's flag count.
create or replace function public.append_exam_flag(p_attempt_id uuid, p_flag jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  update public.exam_attempts set flags = coalesce(flags, '[]'::jsonb) || jsonb_build_array(p_flag)
   where id = p_attempt_id returning jsonb_array_length(flags) into v_count;
  update public.proctoring_sessions set flags = coalesce(flags, '[]'::jsonb) || jsonb_build_array(p_flag)
   where exam_attempt_id = p_attempt_id;
  return v_count;
end $$;

-- One winner per attempt: returns true only for the caller that moved it out of not_started/in_progress.
create or replace function public.claim_exam_submit(p_attempt_id uuid, p_status text, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_status not in ('submitted', 'terminated', 'auto_submitted') then raise exception 'bad status %', p_status; end if;
  update public.exam_attempts
     set status = p_status, submitted_at = now(), last_saved_at = now(),
         device_info = coalesce(device_info, '{}'::jsonb) || jsonb_build_object('submit_reason', p_reason)
   where id = p_attempt_id and status in ('not_started', 'in_progress')
  returning id into v_id;
  return v_id is not null;
end $$;

create table if not exists lms.counters (key text primary key, value bigint not null);
create or replace function public.next_hall_ticket_no(p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into lms.counters(key, value)
    select 'ht:' || p_prefix, coalesce(max(nullif(regexp_replace(substr(hall_ticket_no, length(p_prefix) + 1), '\D', '', 'g'), '')::bigint), 0)
      from public.exam_registrations where hall_ticket_no like p_prefix || '%'
  on conflict (key) do nothing;
  update lms.counters set value = value + 1 where key = 'ht:' || p_prefix returning value into v;
  return p_prefix || lpad(v::text, 4, '0');
end $$;

-- Service-side only.
revoke all on function public.append_exam_flag(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.claim_exam_submit(uuid, text, text) from public, anon, authenticated;
revoke all on function public.next_hall_ticket_no(text) from public, anon, authenticated;
revoke all on function public.auto_grade_exam_attempt(uuid) from public, anon, authenticated;
grant execute on function public.append_exam_flag(uuid, jsonb), public.claim_exam_submit(uuid, text, text), public.next_hall_ticket_no(text), public.auto_grade_exam_attempt(uuid) to service_role;
