-- SSU ODL LMS — 0006: fix process_results / run_promotion
-- Also casts the computed result status to public.result_status. The record variable `bs` shadowed the table alias `bs` in `select bs.* ... into bs`, which raises
-- "record bs is not assigned yet" at runtime. The alias is renamed; behaviour is otherwise unchanged.
set check_function_bodies = off;

create or replace function public.process_results(p_batch_semester_id uuid, p_publish boolean default false, p_actor uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; e record; s record; ext numeric; intr numeric; tot numeric; g record; n int := 0; pass_pct numeric; passed int; sum_gp numeric; sum_cr int; backlogs int; outcome text; promo jsonb; cred int;
begin
  select x.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters x join public.batches b on b.id = x.batch_id join public.semesters sem on sem.id = x.semester_id where x.id = p_batch_semester_id;
  select pass_percent, promotion_rules into pass_pct, promo from public.programs where id = bs.program_id;
  for e in select * from public.enrolments where batch_id = bs.batch_id and current_semester = bs.sem_no loop
    sum_gp := 0; sum_cr := 0; backlogs := 0; cred := 0;
    for s in select * from public.subjects where program_id = bs.program_id and semester_id = bs.semester_id loop
      intr := public.compute_internal_marks(e.id, s.id);
      ext := null;
      select coalesce(ev.moderated_total, ev.total, ea.auto_score, 0) into ext from public.exam_attempts ea
        join public.exams ex on ex.id = ea.exam_id join public.exam_schedules es on es.id = ex.exam_schedule_id
        left join public.evaluations ev on ev.exam_attempt_id = ea.id
        where ea.student_id = e.student_id and ex.subject_id = s.id and es.batch_semester_id = p_batch_semester_id
        order by ea.submitted_at desc nulls last limit 1;
      tot := round(coalesce(intr,0) + coalesce(ext,0), 2);
      select * into g from public.grade_for(bs.program_id, tot);
      insert into public.results(enrolment_id, batch_semester_id, subject_id, internal_marks, external_marks, total, grade, grade_points, status, published)
        values (e.id, p_batch_semester_id, s.id, coalesce(intr,0), coalesce(ext,0), tot, g.grade, g.points,
                (case when ext is null then 'absent' when tot >= pass_pct then 'pass' else 'fail' end)::public.result_status, p_publish)
        on conflict (enrolment_id, batch_semester_id, subject_id) do update set internal_marks = excluded.internal_marks, external_marks = excluded.external_marks,
          total = excluded.total, grade = excluded.grade, grade_points = excluded.grade_points, status = excluded.status, published = excluded.published;
      if tot >= pass_pct and ext is not null then sum_gp := sum_gp + g.points * s.credits; sum_cr := sum_cr + s.credits; cred := cred + s.credits; else backlogs := backlogs + 1; end if;
      sum_cr := greatest(sum_cr, 0);
    end loop;
    outcome := case when backlogs <= coalesce((promo->>'max_backlogs')::int, 2) then 'promoted' else 'backlog' end;
    insert into public.semester_results(enrolment_id, batch_semester_id, sgpa, credits_earned, backlogs, outcome, published_at)
      values (e.id, p_batch_semester_id, case when (sum_cr + backlogs) > 0 then round(sum_gp / nullif((select sum(credits) from public.subjects where program_id = bs.program_id and semester_id = bs.semester_id),0), 2) else 0 end, cred, backlogs, outcome, case when p_publish then now() else null end)
      on conflict (enrolment_id, batch_semester_id) do update set sgpa = excluded.sgpa, credits_earned = excluded.credits_earned, backlogs = excluded.backlogs, outcome = excluded.outcome, published_at = excluded.published_at;
    if p_publish then
      update public.enrolments set credits_earned = (select coalesce(sum(credits_earned),0) from public.semester_results where enrolment_id = e.id and published_at is not null),
        cgpa = (select round(avg(sgpa),2) from public.semester_results where enrolment_id = e.id and published_at is not null) where id = e.id;
      perform public.transition_enrolment(e.id, 'RESULT_DECLARED', 'Results published for semester ' || bs.sem_no, p_actor);
    end if;
    n := n + 1;
  end loop;
  if p_publish then update public.batch_semesters set results_published_at = now() where id = p_batch_semester_id; end if;
  return n;
end $$;

create or replace function public.run_promotion(p_batch_semester_id uuid, p_actor uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; e record; sr record; promo jsonb; dues boolean; n int := 0; dur int;
begin
  select x.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters x join public.batches b on b.id = x.batch_id join public.semesters sem on sem.id = x.semester_id where x.id = p_batch_semester_id;
  select promotion_rules, duration_semesters into promo, dur from public.programs where id = bs.program_id;
  for e in select * from public.enrolments where batch_id = bs.batch_id and current_semester = bs.sem_no and status in ('RESULT_DECLARED','EXAM_REGISTERED','ACTIVE') loop
    select * into sr from public.semester_results where enrolment_id = e.id and batch_semester_id = p_batch_semester_id;
    if sr.id is null then continue; end if;
    dues := coalesce((promo->>'no_fee_dues')::boolean, true) and exists (select 1 from public.invoices where enrolment_id = e.id and status in ('due','overdue'));
    if sr.outcome = 'promoted' and not dues then
      if bs.sem_no >= dur then
        perform public.transition_enrolment(e.id, 'DEGREE_ELIGIBLE', 'All semesters complete', p_actor);
      else
        update public.enrolments set current_semester = current_semester + 1 where id = e.id;
        perform public.transition_enrolment(e.id, 'PROMOTED', 'Promoted to semester ' || (bs.sem_no + 1), p_actor);
        perform public.transition_enrolment(e.id, 'ACTIVE', 'Semester ' || (bs.sem_no + 1) || ' active', p_actor);
      end if;
    else
      perform public.transition_enrolment(e.id, 'BACKLOG', case when dues then 'Fee dues pending' else 'Backlogs: ' || sr.backlogs end, p_actor);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
