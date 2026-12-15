-- Stage 8 (v2): the learner guards (0014, 0016) police API callers only. Direct database sessions
-- (migrations, seed, operator scripts) do not connect through PostgREST's `authenticator` and are trusted;
-- service-role API calls are trusted as before.
create or replace function lms.is_trusted_caller() returns boolean language sql stable as $$
  select session_user <> 'authenticator' or coalesce(auth.role(), '') = 'service_role';
$$;

create or replace function lms.content_progress_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare it record;
begin
  -- Staff tools and the service role are trusted; only learners' own writes are checked.
  if lms.is_trusted_caller() or lms.is_staff() then return new; end if;
  select ci.type, ci.duration_seconds, ci.chapter_id into it from public.content_items ci where ci.id = new.content_item_id;
  if not found then raise exception 'Unknown content item' using errcode = '23503'; end if;
  if not public.chapter_unlocked(it.chapter_id, new.student_id) then
    raise exception 'This chapter is locked' using errcode = '42501';
  end if;
  if new.completed and it.type = 'video' and coalesce(it.duration_seconds, 0) > 0
     and coalesce(new.watch_seconds, 0) < 0.6 * it.duration_seconds
     and not (tg_op = 'UPDATE' and old.completed) then
    new.completed := false; -- keep the position, but it does not count as watched yet
  end if;
  return new;
end $$;

create or replace function lms.quiz_attempt_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_limit int;
begin
  if lms.is_trusted_caller() or lms.is_staff() or current_setting('lms.grading', true) = 'on' then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Start a quiz from its quiz page' using errcode = '42501';
  elsif tg_op = 'DELETE' then
    raise exception 'Quiz attempts cannot be deleted' using errcode = '42501';
  end if;
  if old.submitted_at is not null then
    raise exception 'This attempt is already submitted' using errcode = '42501';
  end if;
  select time_limit_minutes into v_limit from public.quizzes where id = old.quiz_id;
  if v_limit is not null and now() > old.started_at + make_interval(mins => v_limit + 2) then
    raise exception 'Time is up for this attempt' using errcode = '42501';
  end if;
  -- Only the answers are the learner's to change.
  new.quiz_id := old.quiz_id; new.student_id := old.student_id; new.question_ids := old.question_ids; new.started_at := old.started_at;
  new.score := old.score; new.max_score := old.max_score; new.passed := old.passed; new.submitted_at := old.submitted_at;
  return new;
end $$;

create or replace function lms.submission_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_a record; v_prev int; v_graded boolean; v_rule jsonb; v_max int; v_until timestamptz;
begin
  if lms.is_trusted_caller() or lms.is_staff() then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' then
    raise exception 'Submissions cannot be changed once sent; submit a new attempt instead' using errcode = '42501';
  end if;
  select * into v_a from public.assignments where id = new.assignment_id;
  if not found or v_a.subject_id not in (select lms.my_subject_ids()) then
    raise exception 'Assignment not available' using errcode = '42501';
  end if;
  select coalesce(max(attempt_no), 0), coalesce(bool_or(marks is not null), false) into v_prev, v_graded
    from public.submissions where assignment_id = new.assignment_id and student_id = new.student_id;
  if v_graded then raise exception 'This assignment has already been graded' using errcode = '42501'; end if;
  v_rule := coalesce(v_a.resubmission_rule, '{}'::jsonb);
  v_max := 1 + coalesce((v_rule->>'allowed')::int, 0);
  if v_prev + 1 > v_max then raise exception 'Resubmission limit reached' using errcode = '42501'; end if;
  if v_a.due_at is not null then
    v_until := v_a.due_at + make_interval(days => coalesce((v_rule->>'late_days')::int, 0));
    if now() > v_until then raise exception 'The late submission window has closed' using errcode = '42501'; end if;
  end if;
  new.attempt_no := v_prev + 1; new.submitted_at := now();
  new.marks := null; new.feedback := null; new.graded_at := null; new.graded_by := null; new.rubric_scores := null;
  new.peer_reviews := null; new.similarity_score := null; new.similarity_report_url := null;
  return new;
end $$;
