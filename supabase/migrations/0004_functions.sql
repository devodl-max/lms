-- SSU ODL LMS — 0004: business functions (called from server actions / edge functions via service role, or RPC)
set check_function_bodies = off;

-- ---------- Activity log helper ----------
create or replace function public.log_activity(p_action text, p_entity_type text default null, p_entity_id text default null, p_meta jsonb default '{}'::jsonb, p_ip text default null, p_ua text default null, p_fp text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity_logs(user_id, role, action, entity_type, entity_id, meta, ip, user_agent, device_fingerprint)
  values (auth.uid(), array_to_string(lms.current_roles(), ','), p_action, p_entity_type, p_entity_id, p_meta, p_ip, p_ua, p_fp);
end $$;

-- ---------- Enrolment ID generation ----------
create sequence if not exists lms.enrolment_seq;
create or replace function lms.next_enrolment_id(p_program_code text, p_year int)
returns text language plpgsql as $$
declare pattern text; seq int; out text;
begin
  select trim(both '"' from value::text) into pattern from public.platform_settings where key = 'enrolment_id_pattern';
  pattern := coalesce(pattern, 'SSU/OL/{PROGRAM}/{YEAR}/{SEQ:4}');
  select count(*) + 1 into seq from public.enrolments e join public.programs p on p.id = e.program_id
    where p.code = p_program_code and extract(year from e.created_at) = p_year;
  out := replace(replace(pattern, '{PROGRAM}', p_program_code), '{YEAR}', p_year::text);
  out := regexp_replace(out, '\{SEQ:(\d+)\}', lpad(seq::text, coalesce(substring(out from '\{SEQ:(\d+)\}')::int, 4), '0'));
  return out;
end $$;

-- ---------- Status transitions ----------
create or replace function public.transition_application(p_application_id uuid, p_to public.application_status, p_reason text default null, p_actor uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare cur public.application_status;
begin
  select status into cur from public.applications where id = p_application_id for update;
  update public.applications set status = p_to,
    remarks = remarks || jsonb_build_array(jsonb_build_object('by', coalesce(p_actor, auth.uid()), 'at', now(), 'text', coalesce(p_reason,''), 'status', p_to))
    where id = p_application_id;
  insert into public.status_transitions(entity_type, entity_id, from_status, to_status, actor_id, reason)
    values ('application', p_application_id, cur::text, p_to::text, coalesce(p_actor, auth.uid()), p_reason);
end $$;

create or replace function public.transition_enrolment(p_enrolment_id uuid, p_to public.student_status, p_reason text default null, p_actor uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare cur public.student_status;
begin
  select status into cur from public.enrolments where id = p_enrolment_id for update;
  update public.enrolments set status = p_to,
    status_history = status_history || jsonb_build_array(jsonb_build_object('from', cur, 'to', p_to, 'at', now(), 'by', coalesce(p_actor, auth.uid()), 'reason', coalesce(p_reason,'')))
    where id = p_enrolment_id;
  insert into public.status_transitions(entity_type, entity_id, from_status, to_status, actor_id, reason)
    values ('enrolment', p_enrolment_id, cur::text, p_to::text, coalesce(p_actor, auth.uid()), p_reason);
end $$;

-- ---------- Mentor auto-assignment (least loaded under cap) ----------
create or replace function public.assign_mentor(p_student_id uuid, p_batch_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare cap int; m uuid;
begin
  select coalesce((value)::int, 250) into cap from public.platform_settings where key = 'mentor_cap';
  select p.id into m from public.profiles p
    left join public.mentor_assignments ma on ma.mentor_id = p.id and ma.active
    where 'mentor' = any(p.roles) and p.is_active
    group by p.id having count(ma.id) < coalesce(cap, 250)
    order by count(ma.id) asc, p.created_at asc limit 1;
  if m is null then return null; end if;
  insert into public.mentor_assignments(mentor_id, student_id, batch_id) values (m, p_student_id, p_batch_id)
    on conflict (mentor_id, student_id) do update set active = true, batch_id = excluded.batch_id;
  return m;
end $$;

create or replace function public.mentor_load(p_mentor_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.mentor_assignments where mentor_id = p_mentor_id and active;
$$;

-- ---------- Enrol a FEE_PAID application ----------
create or replace function public.enrol_from_application(p_application_id uuid, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a record; p record; eid text; enr uuid; b record;
begin
  select * into a from public.applications where id = p_application_id;
  if a.user_id is null then raise exception 'application has no user'; end if;
  select * into p from public.programs where id = a.program_id;
  select * into b from public.batches where id = a.batch_id;
  eid := lms.next_enrolment_id(p.code, extract(year from now())::int);
  insert into public.enrolments(student_id, application_id, program_id, batch_id, enrolment_id, status, status_history)
    values (a.user_id, a.id, a.program_id, a.batch_id, eid, 'ENROLLED', jsonb_build_array(jsonb_build_object('to','ENROLLED','at',now(),'by',coalesce(p_actor,auth.uid()))))
    on conflict (student_id, program_id, batch_id) do update set status = 'ENROLLED' returning id into enr;
  update public.profiles set roles = array_remove(array_append(roles, 'student'::public.user_role), 'applicant'::public.user_role),
    full_name = coalesce(nullif(full_name,''), a.applicant->>'full_name'), mobile = coalesce(mobile, a.mobile),
    dob = coalesce(dob, (a.applicant->>'dob')::date), gender = coalesce(gender, a.applicant->>'gender'), category = coalesce(category, a.applicant->>'category'),
    aadhaar_verified = a.aadhaar_verified, aadhaar_ref = coalesce(aadhaar_ref, a.aadhaar_ref)
    where id = a.user_id;
  perform public.transition_application(p_application_id, 'ENROLLED', 'Fee paid, enrolment created ' || eid, p_actor);
  perform public.assign_mentor(a.user_id, a.batch_id);
  -- batch group membership
  insert into public.groups(name, type, batch_id) select p.code || ' ' || b.intake_label, 'batch', b.id
    where not exists (select 1 from public.groups where type='batch' and batch_id = b.id);
  insert into public.group_members(group_id, user_id) select id, a.user_id from public.groups where type='batch' and batch_id = b.id on conflict do nothing;
  if b.start_date <= current_date then perform public.transition_enrolment(enr, 'ACTIVE', 'Batch already started', p_actor); end if;
  return enr;
end $$;

-- ---------- Chapter unlock check ----------
create or replace function public.chapter_unlocked(p_chapter_id uuid, p_student_id uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare ch record; sid uuid := coalesce(p_student_id, auth.uid()); passed boolean; rule text;
begin
  select * into ch from public.chapters where id = p_chapter_id;
  if ch.prerequisite_chapter_id is null then return true; end if;
  if exists (select 1 from public.chapter_unlocks where chapter_id = p_chapter_id and student_id = sid) then return true; end if;
  rule := coalesce(ch.unlock_rule->>'type', 'prev_quiz_passed');
  if rule = 'none' then return true; end if;
  if rule = 'prev_quiz_passed' then
    select bool_or(coalesce(qa.passed,false)) into passed from public.quizzes q
      left join public.quiz_attempts qa on qa.quiz_id = q.id and qa.student_id = sid
      where q.chapter_id = ch.prerequisite_chapter_id and not q.is_embedded_in_video;
    if passed is null then
      -- no quiz on previous chapter => require content completion
      return not exists (select 1 from public.content_items ci where ci.chapter_id = ch.prerequisite_chapter_id and ci.published_at is not null and ci.deleted_at is null)
        or exists (select 1 from public.content_progress cp join public.content_items ci on ci.id = cp.content_item_id where ci.chapter_id = ch.prerequisite_chapter_id and cp.student_id = sid and cp.completed);
    end if;
    return passed;
  end if;
  if rule = 'prev_content_completed' then
    return not exists (select 1 from public.content_items ci where ci.chapter_id = ch.prerequisite_chapter_id and ci.published_at is not null and ci.deleted_at is null
      and not exists (select 1 from public.content_progress cp where cp.content_item_id = ci.id and cp.student_id = sid and cp.completed));
  end if;
  return true;
end $$;

-- ---------- Quiz grading ----------
create or replace function public.grade_quiz_attempt(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare att record; q record; qq record; score numeric := 0; maxs numeric := 0; ans jsonb; correct jsonb; given jsonb; ok boolean;
begin
  select * into att from public.quiz_attempts where id = p_attempt_id;
  select * into q from public.quizzes where id = att.quiz_id;
  for qq in select * from public.question_bank where id = any(att.question_ids) loop
    maxs := maxs + qq.marks;
    given := att.answers -> qq.id::text;
    correct := qq.answer -> 'correct';
    ok := false;
    if qq.type in ('mcq','true_false') then
      ok := given is not null and (given = correct or (jsonb_typeof(correct)='array' and correct @> jsonb_build_array(given)) or (jsonb_typeof(given)='array' and given = correct));
    elsif qq.type = 'match' then
      ok := given is not null and given = qq.answer -> 'pairs';
    elsif qq.type = 'short' then
      ok := given is not null and lower(trim(given #>> '{}')) = any (select lower(trim(x)) from jsonb_array_elements_text(coalesce(correct,'[]'::jsonb)) x);
    end if;
    if ok then score := score + qq.marks; end if;
  end loop;
  update public.quiz_attempts set score = score, max_score = maxs, submitted_at = now(),
    passed = (maxs > 0 and (score / maxs * 100) >= q.pass_percent) where id = p_attempt_id;
  return jsonb_build_object('score', score, 'max', maxs, 'passed', (maxs > 0 and (score / maxs * 100) >= q.pass_percent));
end $$;

-- ---------- Exam auto-grade objective questions ----------
create or replace function public.auto_grade_exam_attempt(p_attempt_id uuid)
returns numeric language plpgsql security definer set search_path = public as $$
declare att record; pp record; qq record; score numeric := 0; given jsonb; correct jsonb; ok boolean;
begin
  select * into att from public.exam_attempts where id = p_attempt_id;
  select * into pp from public.papers where id = att.paper_id;
  if pp.id is null then return 0; end if;
  for qq in select * from public.question_bank where id = any(pp.question_ids) and type in ('mcq','true_false','match') loop
    given := att.answers -> qq.id::text; correct := qq.answer -> 'correct'; ok := false;
    if qq.type in ('mcq','true_false') then ok := given is not null and (given = correct or (jsonb_typeof(correct)='array' and correct @> jsonb_build_array(given)));
    elsif qq.type = 'match' then ok := given is not null and given = qq.answer -> 'pairs'; end if;
    if ok then score := score + qq.marks; end if;
  end loop;
  update public.exam_attempts set auto_score = score where id = p_attempt_id;
  return score;
end $$;

-- ---------- Internal marks ----------
create or replace function public.compute_internal_marks(p_enrolment_id uuid, p_subject_id uuid)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare e record; w jsonb; quiz_pct numeric; asg_pct numeric; forum_pct numeric; att_pct numeric; total numeric;
begin
  select * into e from public.enrolments where id = p_enrolment_id;
  select internal_weightage into w from public.programs where id = e.program_id;
  select coalesce(avg(case when qa.max_score > 0 then qa.score / qa.max_score * 100 end), 0) into quiz_pct
    from public.quiz_attempts qa join public.quizzes q on q.id = qa.quiz_id
    left join public.chapters c on c.id = q.chapter_id left join public.modules m on m.id = c.module_id
    where qa.student_id = e.student_id and coalesce(q.subject_id, m.subject_id) = p_subject_id and qa.submitted_at is not null;
  select coalesce(avg(case when a.max_marks > 0 then s.marks / a.max_marks * 100 end), 0) into asg_pct
    from public.submissions s join public.assignments a on a.id = s.assignment_id
    where s.student_id = e.student_id and a.subject_id = p_subject_id and s.marks is not null;
  select least(100, count(*) * 10) into forum_pct from public.forum_posts fp join public.forum_threads ft on ft.id = fp.thread_id
    where fp.author_id = e.student_id and ft.subject_id = p_subject_id;
  select coalesce(100.0 * count(*) filter (where a.present) / nullif(count(*),0), 0) into att_pct
    from public.sessions s left join public.attendance a on a.session_id = s.id and a.student_id = e.student_id
    where s.subject_id = p_subject_id and s.status = 'completed';
  total := (quiz_pct * coalesce((w->>'quiz')::numeric,30) + asg_pct * coalesce((w->>'assignment')::numeric,40)
          + forum_pct * coalesce((w->>'forum')::numeric,10) + att_pct * coalesce((w->>'attendance')::numeric,20)) / 100;
  return round(total * coalesce((w->>'internal_share')::numeric,30) / 100, 2);
end $$;

-- ---------- Grade lookup ----------
create or replace function public.grade_for(p_program_id uuid, p_percent numeric)
returns table(grade text, points numeric) language sql stable as $$
  select g->>'grade', (g->>'points')::numeric from public.programs p, jsonb_array_elements(p.grading_scheme) g
  where p.id = p_program_id and p_percent >= (g->>'min')::numeric order by (g->>'min')::numeric desc limit 1;
$$;

-- ---------- Result processing for a batch-semester ----------
create or replace function public.process_results(p_batch_semester_id uuid, p_publish boolean default false, p_actor uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; e record; s record; ext numeric; intr numeric; tot numeric; g record; n int := 0; pass_pct numeric; passed int; sum_gp numeric; sum_cr int; backlogs int; outcome text; promo jsonb; cred int;
begin
  select bs.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters bs join public.batches b on b.id = bs.batch_id join public.semesters sem on sem.id = bs.semester_id where bs.id = p_batch_semester_id;
  select pass_percent, promotion_rules into pass_pct, promo from public.programs where id = bs.program_id;
  for e in select * from public.enrolments where batch_id = bs.batch_id and current_semester = bs.sem_no loop
    sum_gp := 0; sum_cr := 0; backlogs := 0; cred := 0;
    for s in select * from public.subjects where program_id = bs.program_id and semester_id = bs.semester_id loop
      intr := public.compute_internal_marks(e.id, s.id);
      select coalesce(ev.moderated_total, ev.total, ea.auto_score, 0) into ext from public.exam_attempts ea
        join public.exams ex on ex.id = ea.exam_id join public.exam_schedules es on es.id = ex.exam_schedule_id
        left join public.evaluations ev on ev.exam_attempt_id = ea.id
        where ea.student_id = e.student_id and ex.subject_id = s.id and es.batch_semester_id = p_batch_semester_id
        order by ea.submitted_at desc nulls last limit 1;
      tot := round(coalesce(intr,0) + coalesce(ext,0), 2);
      select * into g from public.grade_for(bs.program_id, tot);
      insert into public.results(enrolment_id, batch_semester_id, subject_id, internal_marks, external_marks, total, grade, grade_points, status, published)
        values (e.id, p_batch_semester_id, s.id, coalesce(intr,0), coalesce(ext,0), tot, g.grade, g.points,
                case when ext is null then 'absent' when tot >= pass_pct then 'pass' else 'fail' end, p_publish)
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

-- ---------- Promotion engine ----------
create or replace function public.run_promotion(p_batch_semester_id uuid, p_actor uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; e record; sr record; promo jsonb; dues boolean; n int := 0; dur int;
begin
  select bs.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters bs join public.batches b on b.id = bs.batch_id join public.semesters sem on sem.id = bs.semester_id where bs.id = p_batch_semester_id;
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

-- ---------- Degree eligibility ----------
create or replace function public.check_degree_eligibility(p_enrolment_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e record; p record; rules jsonb; sems_passed int; sems_total int; dues boolean; project_done boolean; dur_ok boolean; checks jsonb;
begin
  select * into e from public.enrolments where id = p_enrolment_id;
  select * into p from public.programs where id = e.program_id;
  rules := p.degree_rules;
  select count(*) into sems_passed from public.semester_results where enrolment_id = e.id and outcome = 'promoted' and published_at is not null;
  sems_total := p.duration_semesters;
  dues := exists (select 1 from public.invoices where (enrolment_id = e.id or student_id = e.student_id) and status in ('due','overdue'));
  project_done := exists (select 1 from public.results r join public.subjects s on s.id = r.subject_id where r.enrolment_id = e.id and s.type = 'project' and r.status = 'pass')
                  or not exists (select 1 from public.subjects where program_id = e.program_id and type = 'project');
  dur_ok := e.created_at <= now() - make_interval(months => 6 * (coalesce((rules->>'min_duration_semesters')::int, sems_total) - 1));
  checks := jsonb_build_object(
    'all_semesters_passed', jsonb_build_object('ok', sems_passed >= sems_total, 'detail', sems_passed || '/' || sems_total || ' semesters passed'),
    'project_done', jsonb_build_object('ok', project_done, 'detail', case when project_done then 'Project/viva passed' else 'Project pending' end),
    'no_dues', jsonb_build_object('ok', not dues, 'detail', case when dues then 'Fee dues pending' else 'No dues' end),
    'min_duration', jsonb_build_object('ok', dur_ok, 'detail', 'Minimum duration ' || case when dur_ok then 'met' else 'not met' end));
  return jsonb_build_object('eligible', (sems_passed >= sems_total) and project_done and (not dues) and dur_ok, 'checks', checks);
end $$;

-- ---------- Learner velocity (fast / slow) ----------
create or replace function public.learner_velocity(p_batch_id uuid)
returns table(student_id uuid, completed int, median int, label text) language sql stable security definer set search_path = public as $$
  with per as (
    select e.student_id, count(cp.id) filter (where cp.completed)::int as completed
    from public.enrolments e left join public.content_progress cp on cp.student_id = e.student_id
    where e.batch_id = p_batch_id group by e.student_id),
  med as (select percentile_cont(0.5) within group (order by completed) as m from per)
  select per.student_id, per.completed, med.m::int,
    case when per.completed >= med.m * 1.25 then 'fast' when per.completed <= med.m * 0.6 then 'slow' else 'on_track' end
  from per, med;
$$;

-- ---------- Dropout risk score (0-100) ----------
create or replace function public.dropout_risk(p_student_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare last_login timestamptz; days int; att numeric; quiz numeric; overdue int; score int := 0; reasons text[] := '{}';
begin
  select last_login_at into last_login from public.profiles where id = p_student_id;
  days := coalesce(extract(day from now() - last_login)::int, 30);
  if days > 14 then score := score + 40; reasons := reasons || ('No login for ' || days || ' days'); elsif days > 7 then score := score + 20; reasons := reasons || ('No login for ' || days || ' days'); end if;
  select coalesce(100.0 * count(*) filter (where a.present) / nullif(count(*),0), 100) into att from public.sessions s
    join public.enrolments e on e.student_id = p_student_id
    join public.batch_semesters bs on bs.id = s.batch_semester_id and bs.batch_id = e.batch_id
    left join public.attendance a on a.session_id = s.id and a.student_id = p_student_id where s.status = 'completed';
  if att < 50 then score := score + 30; reasons := reasons || ('Attendance ' || round(att) || '%'); elsif att < 75 then score := score + 15; reasons := reasons || ('Attendance ' || round(att) || '%'); end if;
  select coalesce(avg(score / nullif(max_score,0) * 100), 100) into quiz from public.quiz_attempts where student_id = p_student_id and submitted_at is not null;
  if quiz < 40 then score := score + 20; reasons := reasons || ('Quiz average ' || round(quiz) || '%'); end if;
  select count(*) into overdue from public.assignments a join public.enrolments e on e.student_id = p_student_id
    join public.subjects s on s.id = a.subject_id and s.program_id = e.program_id
    where a.due_at < now() and not exists (select 1 from public.submissions sb where sb.assignment_id = a.id and sb.student_id = p_student_id);
  if overdue > 0 then score := score + least(10, overdue * 5); reasons := reasons || (overdue || ' overdue assignment(s)'); end if;
  return jsonb_build_object('score', least(score,100), 'level', case when score >= 60 then 'high' when score >= 30 then 'medium' else 'low' end, 'reasons', to_jsonb(reasons));
end $$;

-- ---------- Session generation from timetable template ----------
create or replace function public.generate_sessions(p_batch_semester_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; tpl record; slot jsonb; d date; n int := 0; dow int; st timestamptz; en timestamptz; b record;
begin
  select * into bs from public.batch_semesters where id = p_batch_semester_id;
  select * into b from public.batches where id = bs.batch_id;
  select * into tpl from public.timetable_templates where batch_semester_id = p_batch_semester_id;
  if tpl.id is null then return 0; end if;
  d := bs.start_date;
  while d <= bs.end_date loop
    dow := extract(isodow from d);
    if not exists (select 1 from public.academic_calendar ac where ac.event_type = 'holiday' and ac.date <= d and coalesce(ac.end_date, ac.date) >= d and (ac.batch_id = bs.batch_id or ac.program_id = b.program_id or (ac.batch_id is null and ac.program_id is null))) then
      for slot in select * from jsonb_array_elements(tpl.weekly_grid) loop
        if (slot->>'day')::int = dow then
          st := (d::text || ' ' || (slot->>'start') || ' Asia/Kolkata')::timestamptz;
          en := (d::text || ' ' || (slot->>'end') || ' Asia/Kolkata')::timestamptz;
          if not exists (select 1 from public.sessions s where s.batch_semester_id = p_batch_semester_id and s.subject_id = (slot->>'subject_id')::uuid and s.starts_at = st) then
            insert into public.sessions(batch_semester_id, subject_id, faculty_id, title, starts_at, ends_at, provider, audio_only)
              values (p_batch_semester_id, (slot->>'subject_id')::uuid, nullif(slot->>'faculty_id','')::uuid,
                      (select name from public.subjects where id = (slot->>'subject_id')::uuid), st, en, coalesce((slot->>'provider')::public.session_provider,'teams'), coalesce((slot->>'audio_only')::boolean,false));
            n := n + 1;
          end if;
        end if;
      end loop;
    end if;
    d := d + 1;
  end loop;
  return n;
end $$;

-- ---------- Clone curriculum from one program (optionally for new program) ----------
create or replace function public.clone_curriculum(p_from_program uuid, p_to_program uuid)
returns int language plpgsql security definer set search_path = public as $$
declare s record; m record; c record; new_sem uuid; new_sub uuid; new_mod uuid; new_ch uuid; n int := 0; chapter_map jsonb := '{}'::jsonb;
begin
  for s in select sub.*, sem.number from public.subjects sub join public.semesters sem on sem.id = sub.semester_id where sub.program_id = p_from_program loop
    select id into new_sem from public.semesters where program_id = p_to_program and number = s.number;
    if new_sem is null then insert into public.semesters(program_id, number, credits_required) values (p_to_program, s.number, 0) returning id into new_sem; end if;
    insert into public.subjects(program_id, semester_id, code, name, credits, type, description, image_url)
      values (p_to_program, new_sem, s.code, s.name, s.credits, s.type, s.description, s.image_url)
      on conflict (program_id, code) do update set name = excluded.name returning id into new_sub;
    for m in select * from public.modules where subject_id = s.id loop
      insert into public.modules(subject_id, "order", title, description) values (new_sub, m."order", m.title, m.description) returning id into new_mod;
      for c in select * from public.chapters where module_id = m.id order by "order" loop
        insert into public.chapters(module_id, "order", title, prerequisite_chapter_id, unlock_rule, estimated_hours)
          values (new_mod, c."order", c.title, (chapter_map->>c.prerequisite_chapter_id::text)::uuid, c.unlock_rule, c.estimated_hours) returning id into new_ch;
        chapter_map := chapter_map || jsonb_build_object(c.id::text, new_ch);
        insert into public.content_items(chapter_id, type, title, "order", primary_url, backup_url, file_ref, is_downloadable, published_at, duration_seconds, video_index)
          select new_ch, type, title, "order", primary_url, backup_url, file_ref, is_downloadable, published_at, duration_seconds, video_index from public.content_items where chapter_id = c.id and deleted_at is null;
        n := n + 1;
      end loop;
    end loop;
  end loop;
  return n;
end $$;

-- ---------- Student data export ("download my data") ----------
create or replace function public.export_my_data()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(p) - 'aadhaar_ref' from public.profiles p where id = auth.uid()),
    'enrolments', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from public.enrolments e where student_id = auth.uid()),
    'results', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.results r where enrolment_id in (select lms.my_enrolment_ids()) and published),
    'attendance', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.attendance a where student_id = auth.uid()),
    'submissions', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.submissions s where student_id = auth.uid()),
    'quiz_attempts', (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from public.quiz_attempts q where student_id = auth.uid()),
    'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.payments p where student_id = auth.uid()),
    'certificates', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.certificates c where enrolment_id in (select lms.my_enrolment_ids())),
    'activity', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from (select * from public.activity_logs where user_id = auth.uid() order by created_at desc limit 500) l),
    'exported_at', now());
$$;

-- ---------- Retention purge (never before retention_until, never with legal hold) ----------
create or replace function public.purge_expired_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n1 int; n2 int;
begin
  delete from public.proctoring_sessions where retention_until < current_date and not legal_hold;
  get diagnostics n1 = row_count;
  delete from public.activity_logs where created_at < now() - make_interval(years => (select retain_years from public.data_retention where entity = 'activity_logs'));
  get diagnostics n2 = row_count;
  return jsonb_build_object('proctoring_sessions', n1, 'activity_logs', n2);
end $$;

-- ---------- Auto-create profile on auth signup ----------
create or replace function lms.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, email, full_name, identity_provider, roles, photo_url)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
          coalesce(new.raw_app_meta_data->>'provider','email'),
          case when new.email like '%@srisriuniversity.edu.in' then '{student}'::public.user_role[] else '{applicant}'::public.user_role[] end,
          new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function lms.handle_new_user();

-- ---------- Public certificate verification ----------
create or replace function public.verify_certificate(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when c.id is null then jsonb_build_object('valid', false)
  else jsonb_build_object('valid', c.valid, 'type', c.type, 'name', p.full_name, 'program', pr.name, 'enrolment_id', e.enrolment_id,
       'issued_at', c.issued_at, 'sha256', c.sha256, 'batch', b.intake_label) end
  from (select p_token as t) x
  left join public.certificates c on c.qr_token = x.t
  left join public.enrolments e on e.id = c.enrolment_id
  left join public.profiles p on p.id = e.student_id
  left join public.programs pr on pr.id = e.program_id
  left join public.batches b on b.id = e.batch_id;
$$;
grant execute on function public.verify_certificate(text) to anon, authenticated;

-- ---------- Dashboard aggregates ----------
create or replace function public.student_dashboard()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'enrolment', (select to_jsonb(e) || jsonb_build_object('program', to_jsonb(p), 'batch', to_jsonb(b)) from public.enrolments e join public.programs p on p.id = e.program_id join public.batches b on b.id = e.batch_id where e.student_id = auth.uid() order by e.created_at desc limit 1),
    'semester', (select to_jsonb(bs) || jsonb_build_object('number', sem.number, 'credits_required', sem.credits_required) from public.enrolments e join public.batch_semesters bs on bs.batch_id = e.batch_id join public.semesters sem on sem.id = bs.semester_id and sem.number = e.current_semester where e.student_id = auth.uid() limit 1),
    'mentor', (select jsonb_build_object('id', p.id, 'name', p.full_name, 'email', p.email, 'mobile', p.mobile, 'photo', p.photo_url) from public.mentor_assignments ma join public.profiles p on p.id = ma.mentor_id where ma.student_id = auth.uid() and ma.active limit 1),
    'fee_due', (select coalesce(sum(amount),0) from public.invoices where student_id = auth.uid() and status in ('due','overdue')),
    'unread_notifications', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null),
    'unread_forum', (select count(*) from public.forum_threads where subject_id in (select lms.my_subject_ids()) and updated_at > now() - interval '7 days'),
    'badges', (select coalesce(jsonb_agg(to_jsonb(bd)), '[]') from public.badges bd where student_id = auth.uid()),
    'streak_days', (select count(distinct date(created_at)) from public.activity_logs where user_id = auth.uid() and created_at > now() - interval '7 days')
  );
$$;
