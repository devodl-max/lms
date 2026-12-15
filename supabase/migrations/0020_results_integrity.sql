-- Stage 10 (v2): evaluation, moderation and results integrity.
-- * Any faculty member (and every evaluator for their own scripts) could write evaluations directly over the API,
--   bypassing per-question maxima and the moderation step. Writes now go through the server actions only.
-- * Results could be published while scripts were still being marked (partial totals went out as final).
-- * CGPA was a plain average of SGPAs; UGC CBCS weights each semester by its credits.
-- * A re-evaluation outcome never reached the published result, SGPA or CGPA.

drop policy if exists evaluations_evaluator on public.evaluations;
create policy evaluations_staff_read on public.evaluations for select to authenticated using (
  evaluator_id = auth.uid() or moderated_by = auth.uid()
  or exam_attempt_id in (select ea.id from public.exam_attempts ea join public.exams ex on ex.id = ea.exam_id
                          where ex.subject_id in (select lms.faculty_subject_ids())));

insert into public.platform_settings(key, value) values ('re_evaluation_window_days', '15'::jsonb)
on conflict (key) do nothing;

-- Credit-weighted CGPA over published semesters.
create or replace function public.compute_cgpa(p_enrolment_id uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select round(sum(sr.sgpa * c.cr) / nullif(sum(c.cr), 0), 2)
    from public.semester_results sr
    join public.batch_semesters x on x.id = sr.batch_semester_id
    cross join lateral (select sum(s.credits)::numeric cr from public.subjects s where s.semester_id = x.semester_id) c
   where sr.enrolment_id = p_enrolment_id and sr.published_at is not null;
$$;

-- Scripts that would publish incomplete marks.
create or replace function public.pending_evaluations(p_batch_semester_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.exam_attempts ea
    join public.exams ex on ex.id = ea.exam_id join public.exam_schedules es on es.id = ex.exam_schedule_id
    left join public.evaluations ev on ev.exam_attempt_id = ea.id
   where es.batch_semester_id = p_batch_semester_id
     and (ea.status = 'in_progress' or ev.status in ('assigned', 'in_progress', 're_evaluation'));
$$;

create or replace function public.process_results(p_batch_semester_id uuid, p_publish boolean default false, p_actor uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; e record; s record; ext numeric; intr numeric; tot numeric; g record; n int := 0; pass_pct numeric; sum_gp numeric; sum_cr int; backlogs int; outcome text; promo jsonb; cred int; v_pending int;
begin
  if p_publish then
    v_pending := public.pending_evaluations(p_batch_semester_id);
    if v_pending > 0 then
      raise exception '% script(s) are still being evaluated or re-evaluated; finish them before publishing', v_pending using errcode = 'P0001';
    end if;
  end if;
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
          and ea.status in ('submitted', 'auto_submitted', 'terminated')
        order by ea.submitted_at desc nulls last limit 1;
      tot := round(coalesce(intr, 0) + coalesce(ext, 0), 2);
      select * into g from public.grade_for(bs.program_id, tot);
      insert into public.results(enrolment_id, batch_semester_id, subject_id, internal_marks, external_marks, total, grade, grade_points, status, published)
        values (e.id, p_batch_semester_id, s.id, coalesce(intr, 0), coalesce(ext, 0), tot, g.grade, g.points,
                (case when ext is null then 'absent' when tot >= pass_pct then 'pass' else 'fail' end)::public.result_status, p_publish)
        on conflict (enrolment_id, batch_semester_id, subject_id) do update set internal_marks = excluded.internal_marks, external_marks = excluded.external_marks,
          total = excluded.total, grade = excluded.grade, grade_points = excluded.grade_points, status = excluded.status, published = excluded.published;
      if tot >= pass_pct and ext is not null then sum_gp := sum_gp + g.points * s.credits; sum_cr := sum_cr + s.credits; cred := cred + s.credits; else backlogs := backlogs + 1; end if;
    end loop;
    outcome := case when backlogs <= coalesce((promo->>'max_backlogs')::int, 2) then 'promoted' else 'backlog' end;
    insert into public.semester_results(enrolment_id, batch_semester_id, sgpa, credits_earned, backlogs, outcome, published_at)
      values (e.id, p_batch_semester_id, case when (sum_cr + backlogs) > 0 then round(sum_gp / nullif((select sum(credits) from public.subjects where program_id = bs.program_id and semester_id = bs.semester_id), 0), 2) else 0 end, cred, backlogs, outcome, case when p_publish then now() else null end)
      on conflict (enrolment_id, batch_semester_id) do update set sgpa = excluded.sgpa, credits_earned = excluded.credits_earned, backlogs = excluded.backlogs, outcome = excluded.outcome, published_at = excluded.published_at;
    if p_publish then
      update public.enrolments set credits_earned = (select coalesce(sum(credits_earned), 0) from public.semester_results where enrolment_id = e.id and published_at is not null),
        cgpa = public.compute_cgpa(e.id) where id = e.id;
      perform public.transition_enrolment(e.id, 'RESULT_DECLARED', 'Results published for semester ' || bs.sem_no, p_actor);
    end if;
    n := n + 1;
  end loop;
  if p_publish then update public.batch_semesters set results_published_at = now() where id = p_batch_semester_id; end if;
  return n;
end $$;

-- Carry a re-evaluation outcome into the published result, the semester SGPA/credits/backlogs and the CGPA,
-- without re-running semester-wide status transitions. Returns the new subject total, or null if nothing to update.
create or replace function public.apply_re_evaluation(p_evaluation_id uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare v record; r record; pass_pct numeric; ext numeric; tot numeric; g record; sem_cr numeric;
begin
  select ev.moderated_total, ev.total, ea.auto_score, ea.student_id, ex.subject_id, es.batch_semester_id, b.program_id, b.id batch_id, x.semester_id
    into v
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
  tot := round(coalesce(r.internal_marks, 0) + ext, 2);
  select * into g from public.grade_for(v.program_id, tot);
  update public.results set external_marks = ext, total = tot, grade = g.grade, grade_points = g.points,
         status = (case when tot >= pass_pct then 'pass' else 'fail' end)::public.result_status
   where id = r.id;
  select sum(credits)::numeric into sem_cr from public.subjects where semester_id = v.semester_id;
  update public.semester_results sr set
      sgpa = coalesce(round((select sum(res.grade_points * s.credits) from public.results res join public.subjects s on s.id = res.subject_id
                              where res.enrolment_id = r.enrolment_id and res.batch_semester_id = v.batch_semester_id and res.status = 'pass') / nullif(sem_cr, 0), 2), 0),
      credits_earned = (select coalesce(sum(s.credits), 0) from public.results res join public.subjects s on s.id = res.subject_id
                         where res.enrolment_id = r.enrolment_id and res.batch_semester_id = v.batch_semester_id and res.status = 'pass'),
      backlogs = (select count(*) from public.results res where res.enrolment_id = r.enrolment_id and res.batch_semester_id = v.batch_semester_id and res.status <> 'pass')
   where sr.enrolment_id = r.enrolment_id and sr.batch_semester_id = v.batch_semester_id;
  if r.published then
    update public.enrolments set cgpa = public.compute_cgpa(r.enrolment_id),
           credits_earned = (select coalesce(sum(credits_earned), 0) from public.semester_results where enrolment_id = r.enrolment_id and published_at is not null)
     where id = r.enrolment_id;
  end if;
  return tot;
end $$;

revoke all on function public.apply_re_evaluation(uuid) from public, anon, authenticated;
revoke all on function public.pending_evaluations(uuid) from public, anon;
grant execute on function public.apply_re_evaluation(uuid) to service_role;
