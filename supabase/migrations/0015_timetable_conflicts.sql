-- Stage 7 (v2): timetable conflicts + change notices.
-- session_conflicts(): for proposed (start, end) of a session, list clashes with
--   * another live session of the same batch-semester (students cannot attend both),
--   * another live session taught by the same faculty member (any batch),
--   * an academic-calendar holiday covering the IST date.
-- Used by the admin timetable before saving a reschedule or edit. Service role / staff only.

create or replace function public.session_conflicts(p_session_id uuid, p_starts timestamptz, p_ends timestamptz, p_faculty_id uuid default null)
returns table (kind text, detail text, other_session_id uuid)
language sql stable security definer set search_path = public as $$
  with me as (
    select s.id, s.batch_semester_id, coalesce(p_faculty_id, s.faculty_id) faculty_id, bs.batch_id, b.program_id
      from public.sessions s join public.batch_semesters bs on bs.id = s.batch_semester_id join public.batches b on b.id = bs.batch_id
     where s.id = p_session_id
  )
  select 'batch'::text, coalesce(o.title, 'Another class') || ' (' || to_char(o.starts_at at time zone 'Asia/Kolkata', 'DD Mon HH12:MI AM') || ')', o.id
    from public.sessions o, me
   where o.batch_semester_id = me.batch_semester_id and o.id <> me.id and o.status <> 'cancelled'
     and o.starts_at < p_ends and o.ends_at > p_starts
  union all
  select 'faculty', coalesce(o.title, 'Another class') || ' for another batch (' || to_char(o.starts_at at time zone 'Asia/Kolkata', 'DD Mon HH12:MI AM') || ')', o.id
    from public.sessions o, me
   where me.faculty_id is not null and o.faculty_id = me.faculty_id and o.id <> me.id and o.status <> 'cancelled'
     and o.batch_semester_id <> me.batch_semester_id
     and o.starts_at < p_ends and o.ends_at > p_starts
  union all
  select 'holiday', ac.title || ' (' || to_char(ac.date, 'DD Mon') || ')', null::uuid
    from public.academic_calendar ac, me
   where ac.event_type = 'holiday'
     and ac.date <= (p_starts at time zone 'Asia/Kolkata')::date and coalesce(ac.end_date, ac.date) >= (p_starts at time zone 'Asia/Kolkata')::date
     and (ac.batch_id = me.batch_id or ac.program_id = me.program_id or (ac.batch_id is null and ac.program_id is null));
$$;
revoke all on function public.session_conflicts(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.session_conflicts(uuid, timestamptz, timestamptz, uuid) to service_role;

insert into public.notification_templates(key, subject, body, sms, channels) values
 ('class_rescheduled',
  'Class moved – {{subject}}',
  E'Your live class "{{subject}}" has moved.\n\nWas: {{old_when}}\nNow: {{new_when}}\n{{reason}}\nThe Join button on your dashboard follows the new time.',
  'SSU: {{subject}} class moved to {{new_when}}.',
  '{dashboard,email,sms}'),
 ('class_cancelled',
  'Class cancelled – {{subject}}',
  E'Your live class "{{subject}}" on {{old_when}} has been cancelled.\n{{reason}}\nWatch your dashboard for the make-up class.',
  'SSU: {{subject}} class on {{old_when}} is cancelled.',
  '{dashboard,email,sms}')
on conflict (key) do update set subject = excluded.subject, body = excluded.body, sms = excluded.sms, channels = excluded.channels, updated_at = now();
