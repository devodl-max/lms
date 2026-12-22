-- LMS task list 17-45, part 2: 50% promotion rule (41), grace marks (34), earlier semesters stay open (32).

alter table public.results add column if not exists grace_marks numeric not null default 0;
create table if not exists public.grace_marks (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments(id) on delete cascade,
  batch_semester_id uuid not null references public.batch_semesters(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  marks numeric not null check (marks > 0 and marks <= 20), remarks text not null check (length(trim(remarks)) >= 5),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles(id), decided_by uuid references public.profiles(id),
  decided_at timestamptz, decision_note text, created_at timestamptz not null default now()
);
create unique index if not exists grace_marks_one_pending on public.grace_marks(enrolment_id, batch_semester_id, subject_id) where status = 'pending';
alter table public.grace_marks enable row level security;

update public.programs set promotion_rules = (coalesce(promotion_rules, '{}'::jsonb) - 'max_backlogs' - 'min_credit_percent') || '{"min_pass_percent": 50}'::jsonb;

create or replace function lms.semester_outcome(p_cleared int, p_total int, p_rules jsonb) returns text language sql immutable as $$
  select case when p_total = 0 or p_cleared * 100 >= p_total * coalesce((p_rules->>'min_pass_percent')::numeric, 50) then 'promoted' else 'backlog' end;
$$;
create or replace function lms.approved_grace(p_enrolment uuid, p_bs uuid, p_subject uuid) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(marks), 0) from public.grace_marks where status = 'approved' and enrolment_id = p_enrolment and batch_semester_id = p_bs and subject_id = p_subject;
$$;

-- Recomputes one learner's semester result (and CGPA) from their subject results. A manual override keeps its outcome.
create or replace function public.refresh_semester_result(p_enrolment_id uuid, p_batch_semester_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare x record; cr numeric; tot int; ok int; v_out text;
begin
  select bs.semester_id, b.program_id, p.promotion_rules into x from public.batch_semesters bs join public.batches b on b.id = bs.batch_id join public.programs p on p.id = b.program_id where bs.id = p_batch_semester_id;
  select sum(credits), count(*) into cr, tot from public.subjects where program_id = x.program_id and semester_id = x.semester_id;
  select count(*) into ok from public.results where enrolment_id = p_enrolment_id and batch_semester_id = p_batch_semester_id and status = 'pass';
  v_out := lms.semester_outcome(ok, tot, x.promotion_rules);
  update public.semester_results sr set
      sgpa = coalesce(round((select sum(r.grade_points * s.credits) from public.results r join public.subjects s on s.id = r.subject_id
                              where r.enrolment_id = p_enrolment_id and r.batch_semester_id = p_batch_semester_id and r.status = 'pass') / nullif(cr, 0), 2), 0),
      credits_earned = (select coalesce(sum(s.credits), 0) from public.results r join public.subjects s on s.id = r.subject_id
                         where r.enrolment_id = p_enrolment_id and r.batch_semester_id = p_batch_semester_id and r.status = 'pass'),
      backlogs = tot - ok, outcome = case when sr.override_reason is not null then sr.outcome else v_out end
   where sr.enrolment_id = p_enrolment_id and sr.batch_semester_id = p_batch_semester_id returning sr.outcome into v_out;
  if exists (select 1 from public.semester_results where enrolment_id = p_enrolment_id and batch_semester_id = p_batch_semester_id and published_at is not null) then
    update public.enrolments set cgpa = public.compute_cgpa(p_enrolment_id),
      credits_earned = (select coalesce(sum(credits_earned), 0) from public.semester_results where enrolment_id = p_enrolment_id and published_at is not null)
     where id = p_enrolment_id;
  end if;
  return v_out;
end $$;

create or replace function public.process_results(p_batch_semester_id uuid, p_publish boolean default false, p_actor uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_status text; bs record; e record; s record; ext numeric; intr numeric; grc numeric; tot numeric; g record; n int := 0; pass_pct numeric; v_pending int;
begin
  if p_publish then
    v_pending := public.pending_evaluations(p_batch_semester_id);
    if v_pending > 0 then
      raise exception '% script(s) are still being evaluated or re-evaluated; finish them before publishing', v_pending using errcode = 'P0001';
    end if;
  end if;
  select x.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters x join public.batches b on b.id = x.batch_id join public.semesters sem on sem.id = x.semester_id where x.id = p_batch_semester_id;
  select pass_percent into pass_pct from public.programs where id = bs.program_id;
  -- This semester's learners, plus learners already promoted who still have a paper of this semester to clear.
  for e in select en.* from public.enrolments en where en.batch_id = bs.batch_id and (en.current_semester = bs.sem_no
             or (en.current_semester > bs.sem_no and exists (select 1 from public.semester_results sr where sr.enrolment_id = en.id and sr.batch_semester_id = p_batch_semester_id and sr.backlogs > 0))) loop
    for s in select * from public.subjects where program_id = bs.program_id and semester_id = bs.semester_id loop
      -- For promoted learners a cleared paper stays cleared; only their open papers are recomputed.
      if e.current_semester > bs.sem_no and exists (select 1 from public.results where enrolment_id = e.id and batch_semester_id = p_batch_semester_id and subject_id = s.id and status = 'pass') then continue; end if;
      intr := public.compute_internal_marks(e.id, s.id);
      ext := null; v_status := null;
      grc := lms.approved_grace(e.id, p_batch_semester_id, s.id);
      select coalesce(ev.moderated_total, ev.total, ea.auto_score, 0), ea.status into ext, v_status from public.exam_attempts ea
        join public.exams ex on ex.id = ea.exam_id join public.exam_schedules es on es.id = ex.exam_schedule_id
        left join public.evaluations ev on ev.exam_attempt_id = ea.id
        where ea.student_id = e.student_id and ex.subject_id = s.id and es.batch_semester_id = p_batch_semester_id
          and ea.status in ('submitted', 'auto_submitted', 'terminated')
        order by ea.submitted_at desc nulls last limit 1;
      tot := least(100, round(coalesce(intr, 0) + coalesce(ext, 0) + grc, 2));
      select * into g from public.grade_for(bs.program_id, tot);
      insert into public.results(enrolment_id, batch_semester_id, subject_id, internal_marks, external_marks, grace_marks, total, grade, grade_points, status, published)
        values (e.id, p_batch_semester_id, s.id, coalesce(intr, 0), coalesce(ext, 0), grc, tot, g.grade, g.points,
                (case when v_status = 'terminated' then 'withheld' when ext is null then 'absent' when tot >= pass_pct then 'pass' else 'fail' end)::public.result_status, p_publish)
        on conflict (enrolment_id, batch_semester_id, subject_id) do update set internal_marks = excluded.internal_marks, external_marks = excluded.external_marks,
          grace_marks = excluded.grace_marks, total = excluded.total, grade = excluded.grade, grade_points = excluded.grade_points, status = excluded.status, published = excluded.published;
    end loop;
    insert into public.semester_results(enrolment_id, batch_semester_id, sgpa, credits_earned, backlogs, outcome, published_at)
      values (e.id, p_batch_semester_id, 0, 0, 0, 'backlog', case when p_publish then now() end)
      on conflict (enrolment_id, batch_semester_id) do update set published_at = excluded.published_at;
    perform public.refresh_semester_result(e.id, p_batch_semester_id);
    if p_publish and e.current_semester = bs.sem_no then
      perform public.transition_enrolment(e.id, 'RESULT_DECLARED', 'Results published for semester ' || bs.sem_no, p_actor);
    end if;
    n := n + 1;
  end loop;
  if p_publish then update public.batch_semesters set results_published_at = now() where id = p_batch_semester_id; end if;
  return n;
end $$;

create or replace function public.run_promotion(p_batch_semester_id uuid, p_actor uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare bs record; e record; sr record; promo jsonb; dues boolean; n int := 0; dur int; next_sem uuid; promoted int := 0; v_open int;
begin
  select x.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters x join public.batches b on b.id = x.batch_id join public.semesters sem on sem.id = x.semester_id where x.id = p_batch_semester_id;
  select promotion_rules, duration_semesters into promo, dur from public.programs where id = bs.program_id;
  for e in select * from public.enrolments where batch_id = bs.batch_id and current_semester = bs.sem_no and status in ('RESULT_DECLARED','EXAM_REGISTERED','ACTIVE','BACKLOG') loop
    select * into sr from public.semester_results where enrolment_id = e.id and batch_semester_id = p_batch_semester_id and published_at is not null;
    if sr.id is null then continue; end if;
    dues := coalesce((promo->>'no_fee_dues')::boolean, true) and exists (select 1 from public.invoices where enrolment_id = e.id and status in ('due','overdue'));
    -- The last semester leads to the degree, which needs every paper of every semester cleared.
    select coalesce(sum(backlogs), 0) into v_open from public.semester_results where enrolment_id = e.id and published_at is not null;
    if sr.outcome = 'promoted' and not dues and bs.sem_no < dur then
      update public.enrolments set current_semester = current_semester + 1 where id = e.id;
      perform public.transition_enrolment(e.id, 'PROMOTED', 'Promoted to semester ' || (bs.sem_no + 1) || case when sr.backlogs > 0 then ' with ' || sr.backlogs || ' paper(s) to clear' else '' end, p_actor);
      perform public.transition_enrolment(e.id, 'ACTIVE', 'Semester ' || (bs.sem_no + 1) || ' active', p_actor);
      promoted := promoted + 1;
    elsif sr.outcome = 'promoted' and not dues and v_open = 0 then
      perform public.transition_enrolment(e.id, 'DEGREE_ELIGIBLE', 'All semesters complete', p_actor);
    elsif e.status <> 'BACKLOG' then
      perform public.transition_enrolment(e.id, 'BACKLOG', case when dues then 'Fee dues pending' else 'Papers to clear: ' || greatest(sr.backlogs, v_open) end, p_actor);
    else
      continue;
    end if;
    n := n + 1;
  end loop;
  if promoted > 0 then
    select id into next_sem from public.semesters where program_id = bs.program_id and number = bs.sem_no + 1;
    if next_sem is not null then
      insert into public.batch_semesters(batch_id, semester_id, start_date, end_date)
        values (bs.batch_id, next_sem, greatest(bs.end_date + 1, current_date), greatest(bs.end_date + 1, current_date) + interval '6 months' - interval '1 day')
        on conflict (batch_id, semester_id) do nothing;
    end if;
  end if;
  return n;
end $$;

-- Super admin decision on a grace-marks request; approval updates the result straight away.
create or replace function public.decide_grace_marks(p_id uuid, p_approve boolean, p_actor uuid, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare gm record; r record; pass_pct numeric; v_prog uuid; grc numeric; tot numeric; g record;
begin
  if not exists (select 1 from public.profiles where id = p_actor and 'super_admin' = any(roles)) then
    raise exception 'Only a super admin can decide grace marks' using errcode = '42501';
  end if;
  select * into gm from public.grace_marks where id = p_id for update;
  if gm.id is null then raise exception 'Request not found'; end if;
  if gm.status <> 'pending' then raise exception 'This request was already decided'; end if;
  if gm.requested_by = p_actor then raise exception 'A different person must approve grace marks you requested'; end if;
  update public.grace_marks set status = case when p_approve then 'approved' else 'rejected' end, decided_by = p_actor, decided_at = now(), decision_note = p_note where id = p_id;
  if not p_approve then return 'rejected'; end if;
  select * into r from public.results where enrolment_id = gm.enrolment_id and batch_semester_id = gm.batch_semester_id and subject_id = gm.subject_id for update;
  if r.id is null then raise exception 'There is no result to add marks to'; end if;
  if r.status not in ('pass','fail') then raise exception 'Grace marks need an exam result (this one is %)', r.status; end if;
  select b.program_id into v_prog from public.batch_semesters bs join public.batches b on b.id = bs.batch_id where bs.id = gm.batch_semester_id;
  select pass_percent into pass_pct from public.programs where id = v_prog;
  grc := lms.approved_grace(gm.enrolment_id, gm.batch_semester_id, gm.subject_id);
  tot := least(100, round(r.internal_marks + r.external_marks + grc, 2));
  select * into g from public.grade_for(v_prog, tot);
  update public.results set grace_marks = grc, total = tot, grade = g.grade, grade_points = g.points,
    status = (case when tot >= pass_pct then 'pass' else 'fail' end)::public.result_status where id = r.id;
  return public.refresh_semester_result(gm.enrolment_id, gm.batch_semester_id);
end $$;
revoke all on function public.decide_grace_marks(uuid, boolean, uuid, text) from public, anon, authenticated;
revoke all on function public.refresh_semester_result(uuid, uuid) from public, anon, authenticated;
grant execute on function public.decide_grace_marks(uuid, boolean, uuid, text) to service_role;
grant execute on function public.refresh_semester_result(uuid, uuid) to service_role;

create or replace function public.apply_re_evaluation(p_evaluation_id uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare v record; r record; pass_pct numeric; ext numeric; tot numeric; g record;
begin
  select ev.moderated_total, ev.total, ea.auto_score, ea.student_id, ex.subject_id, es.batch_semester_id, b.program_id, b.id batch_id into v
    from public.evaluations ev join public.exam_attempts ea on ea.id = ev.exam_attempt_id
    join public.exams ex on ex.id = ea.exam_id join public.exam_schedules es on es.id = ex.exam_schedule_id
    join public.batch_semesters x on x.id = es.batch_semester_id join public.batches b on b.id = x.batch_id
   where ev.id = p_evaluation_id;
  if not found then return null; end if;
  select res.* into r from public.results res join public.enrolments en on en.id = res.enrolment_id
   where en.student_id = v.student_id and en.batch_id = v.batch_id and res.batch_semester_id = v.batch_semester_id and res.subject_id = v.subject_id;
  if not found then return null; end if;
  select pass_percent into pass_pct from public.programs where id = v.program_id;
  ext := coalesce(v.moderated_total, v.total, v.auto_score, 0);
  tot := least(100, round(coalesce(r.internal_marks, 0) + ext + r.grace_marks, 2));
  select * into g from public.grade_for(v.program_id, tot);
  update public.results set external_marks = ext, total = tot, grade = g.grade, grade_points = g.points,
         status = (case when tot >= pass_pct then 'pass' else 'fail' end)::public.result_status where id = r.id;
  perform public.refresh_semester_result(r.enrolment_id, v.batch_semester_id);
  return tot;
end $$;

-- The degree needs every paper cleared; being promoted with 50% is not enough for it.
create or replace function public.check_degree_eligibility(p_enrolment_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e record; p record; rules jsonb; sems_passed int; sems_total int; dues boolean; project_done boolean; dur_ok boolean; checks jsonb;
begin
  select * into e from public.enrolments where id = p_enrolment_id;
  select * into p from public.programs where id = e.program_id;
  rules := p.degree_rules;
  select count(*) into sems_passed from public.semester_results where enrolment_id = e.id and outcome = 'promoted' and coalesce(backlogs, 0) = 0 and published_at is not null;
  sems_total := p.duration_semesters;
  dues := exists (select 1 from public.invoices where (enrolment_id = e.id or student_id = e.student_id) and status in ('due','overdue'));
  project_done := exists (select 1 from public.results r join public.subjects s on s.id = r.subject_id where r.enrolment_id = e.id and s.type = 'project' and r.status = 'pass')
                  or not exists (select 1 from public.subjects where program_id = e.program_id and type = 'project');
  dur_ok := e.created_at <= now() - make_interval(months => 6 * (coalesce((rules->>'min_duration_semesters')::int, sems_total) - 1));
  checks := jsonb_build_object(
    'all_semesters_passed', jsonb_build_object('ok', sems_passed >= sems_total, 'detail', sems_passed || '/' || sems_total || ' semesters fully cleared'),
    'project_done', jsonb_build_object('ok', project_done, 'detail', case when project_done then 'Project/viva passed' else 'Project pending' end),
    'no_dues', jsonb_build_object('ok', not dues, 'detail', case when dues then 'Fee dues pending' else 'No dues' end),
    'min_duration', jsonb_build_object('ok', dur_ok, 'detail', 'Minimum duration ' || case when dur_ok then 'met' else 'not met' end));
  return jsonb_build_object('eligible', (sems_passed >= sems_total) and project_done and (not dues) and dur_ok, 'checks', checks);
end $$;

-- Earlier semesters stay fully open after promotion: their chapters no longer need unlocking.
create or replace function public.chapter_unlocked(p_chapter_id uuid, p_student_id uuid default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ch record; sid uuid; passed boolean; rule text;
begin
  sid := case when p_student_id is not null and p_student_id <> auth.uid() and not lms.is_staff() and auth.role() <> 'service_role'
              then auth.uid() else coalesce(p_student_id, auth.uid()) end;
  select * into ch from public.chapters where id = p_chapter_id;
  if not found then return false; end if;
  if ch.prerequisite_chapter_id is null then return true; end if;
  if exists (select 1 from public.modules m join public.subjects s on s.id = m.subject_id join public.semesters sem on sem.id = s.semester_id
              join public.enrolments e on e.program_id = s.program_id and e.student_id = sid and e.current_semester > sem.number where m.id = ch.module_id) then return true; end if;
  if exists (select 1 from public.chapter_unlocks where chapter_id = p_chapter_id and student_id = sid) then return true; end if;
  rule := coalesce(ch.unlock_rule->>'type', 'prev_quiz_passed');
  if rule = 'none' then return true; end if;
  if rule = 'prev_quiz_passed' then
    select bool_or(coalesce(qa.passed, false)) into passed from public.quizzes q
      left join public.quiz_attempts qa on qa.quiz_id = q.id and qa.student_id = sid
     where q.chapter_id = ch.prerequisite_chapter_id and q.published and q.quiz_type = 'chapter_end';
    if passed is not null then return passed; end if;
    rule := 'prev_content_completed';
  end if;
  if rule = 'prev_content_completed' then
    return not exists (select 1 from public.content_items ci
      where ci.chapter_id = ch.prerequisite_chapter_id and ci.published_at is not null and ci.deleted_at is null
        and not exists (select 1 from public.content_progress cp where cp.content_item_id = ci.id and cp.student_id = sid and cp.completed));
  end if;
  return true;
end $$;
