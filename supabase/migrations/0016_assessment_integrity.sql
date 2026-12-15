-- Stage 8 (v2): assessment integrity.
-- Learners could write their own grades over the API (RLS gave them ALL on quiz_attempts and submissions);
-- grade_quiz_attempt() could be called on anyone's attempt; mentors and every evaluator could edit submissions.
-- Continuous evaluation also averaged every quiz attempt (incl. in-video checks), ignored missing assignments
-- and counted attendance across all batches of a subject.

-- 1. Grading: owner (or staff/service) only, once, with unambiguous variable names. ----------------------------
create or replace function public.grade_quiz_attempt(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att record; v_quiz record; v_q record; v_score numeric := 0; v_max numeric := 0; v_given jsonb; v_correct jsonb; v_ok boolean; v_passed boolean;
begin
  select * into v_att from public.quiz_attempts where id = p_attempt_id;
  if not found then raise exception 'Attempt not found' using errcode = 'P0002'; end if;
  if v_att.student_id is distinct from auth.uid() and not lms.is_staff() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not your attempt' using errcode = '42501';
  end if;
  if v_att.submitted_at is not null then
    return jsonb_build_object('score', v_att.score, 'max', v_att.max_score, 'passed', v_att.passed, 'already', true);
  end if;
  select * into v_quiz from public.quizzes where id = v_att.quiz_id;
  for v_q in select * from public.question_bank where id = any(v_att.question_ids) loop
    v_max := v_max + v_q.marks;
    v_given := v_att.answers -> v_q.id::text;
    v_correct := v_q.answer -> 'correct';
    v_ok := false;
    if v_q.type in ('mcq', 'true_false') then
      v_ok := v_given is not null and (v_given = v_correct or (jsonb_typeof(v_correct) = 'array' and v_correct @> jsonb_build_array(v_given)) or (jsonb_typeof(v_given) = 'array' and v_given = v_correct));
    elsif v_q.type = 'match' then
      v_ok := v_given is not null and v_given = v_q.answer -> 'pairs';
    elsif v_q.type = 'short' then
      v_ok := v_given is not null and lower(trim(v_given #>> '{}')) = any (select lower(trim(x)) from jsonb_array_elements_text(coalesce(v_correct, '[]'::jsonb)) x);
    end if;
    if v_ok then v_score := v_score + v_q.marks; end if;
  end loop;
  v_passed := v_max > 0 and (v_score / v_max * 100) >= v_quiz.pass_percent;
  perform set_config('lms.grading', 'on', true);
  update public.quiz_attempts set score = v_score, max_score = v_max, submitted_at = now(), passed = v_passed where id = p_attempt_id;
  perform set_config('lms.grading', 'off', true);
  return jsonb_build_object('score', v_score, 'max', v_max, 'passed', v_passed);
end $$;

-- 2. Quiz attempts: learners may only change their answers, before submission and within the time limit. --------
create or replace function lms.quiz_attempt_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_limit int;
begin
  if coalesce(auth.role(), '') = 'service_role' or lms.is_staff() or current_setting('lms.grading', true) = 'on' then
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
drop trigger if exists quiz_attempt_guard on public.quiz_attempts;
create trigger quiz_attempt_guard before insert or update or delete on public.quiz_attempts
  for each row execute function lms.quiz_attempt_guard();

-- 3. Submissions: learners insert only (deadline + attempt limit enforced here); grading fields are never theirs. ---
create or replace function lms.submission_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_a record; v_prev int; v_graded boolean; v_rule jsonb; v_max int; v_until timestamptz;
begin
  if coalesce(auth.role(), '') = 'service_role' or lms.is_staff() then return coalesce(new, old); end if;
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
drop trigger if exists submission_guard on public.submissions;
create trigger submission_guard before insert or update or delete on public.submissions
  for each row execute function lms.submission_guard();

-- Staff access: read for faculty of the subject, evaluators and the learner's mentor; write (grading) for faculty only.
drop policy if exists submissions_faculty on public.submissions;
create policy submissions_staff_read on public.submissions for select to authenticated using (
  assignment_id in (select a.id from public.assignments a where a.subject_id in (select lms.faculty_subject_ids()))
  or lms.has_role('evaluator') or student_id in (select lms.mentee_ids()));
create policy submissions_faculty_grade on public.submissions for update to authenticated
  using (assignment_id in (select a.id from public.assignments a where a.subject_id in (select lms.faculty_subject_ids())))
  with check (assignment_id in (select a.id from public.assignments a where a.subject_id in (select lms.faculty_subject_ids())));

-- 4. Continuous evaluation: best attempt per chapter/subject quiz (in-video checks are formative), every assignment
--    whose deadline has passed counts (missing = 0), attendance over the learner's own batch only. -----------------
create or replace function public.compute_internal_marks(p_enrolment_id uuid, p_subject_id uuid)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare e record; w jsonb; quiz_pct numeric; asg_pct numeric; forum_pct numeric; att_pct numeric; total numeric;
begin
  select * into e from public.enrolments where id = p_enrolment_id;
  select internal_weightage into w from public.programs where id = e.program_id;
  select coalesce(avg(best), 0) into quiz_pct from (
    select max(case when qa.max_score > 0 then qa.score / qa.max_score * 100 else 0 end) best
      from public.quizzes q
      left join public.chapters c on c.id = q.chapter_id left join public.modules m on m.id = c.module_id
      join public.quiz_attempts qa on qa.quiz_id = q.id and qa.student_id = e.student_id and qa.submitted_at is not null
     where coalesce(q.subject_id, m.subject_id) = p_subject_id and q.published and not q.is_embedded_in_video
     group by q.id) t;
  select coalesce(avg(pct), 0) into asg_pct from (
    select case when a.max_marks > 0 then coalesce(max(s.marks), 0) / a.max_marks * 100 else 0 end pct
      from public.assignments a
      left join public.submissions s on s.assignment_id = a.id and s.student_id = e.student_id and s.marks is not null
     where a.subject_id = p_subject_id and (a.due_at is null or a.due_at < now() or s.id is not null)
     group by a.id, a.max_marks) t;
  select least(100, count(*) * 10) into forum_pct from public.forum_posts fp join public.forum_threads ft on ft.id = fp.thread_id
    where fp.author_id = e.student_id and ft.subject_id = p_subject_id;
  select coalesce(100.0 * count(*) filter (where a.present) / nullif(count(*), 0), 0) into att_pct
    from public.sessions s join public.batch_semesters bs on bs.id = s.batch_semester_id and bs.batch_id = e.batch_id
    left join public.attendance a on a.session_id = s.id and a.student_id = e.student_id
    where s.subject_id = p_subject_id and s.status = 'completed';
  total := (quiz_pct * coalesce((w->>'quiz')::numeric, 30) + asg_pct * coalesce((w->>'assignment')::numeric, 40)
          + forum_pct * coalesce((w->>'forum')::numeric, 10) + att_pct * coalesce((w->>'attendance')::numeric, 20)) / 100;
  return round(total * coalesce((w->>'internal_share')::numeric, 30) / 100, 2);
end $$;
