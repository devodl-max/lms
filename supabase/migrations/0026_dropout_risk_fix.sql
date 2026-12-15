-- Stage 13 (v2): dropout risk.
-- dropout_risk() always failed ("column reference score is ambiguous": a PL/pgSQL variable shadowed
-- quiz_attempts.score). Every caller swallowed the error and treated the learner as "low", so no learner was ever
-- flagged at risk on any dashboard, report or weekly alert job. It was also callable by anyone for anyone.
-- Rewritten with prefixed variables, an access check, and a batch form for dashboards (one call, not one per learner).

create or replace function public.dropout_risk(p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_last timestamptz; v_days int; v_att numeric; v_quiz numeric; v_overdue int; v_score int := 0; v_reasons text[] := '{}';
begin
  if not (lms.is_trusted_caller() or lms.is_staff() or p_student_id = auth.uid()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select last_login_at into v_last from public.profiles where id = p_student_id;
  v_days := coalesce(extract(day from now() - v_last)::int, 30);
  if v_days > 14 then v_score := v_score + 40; v_reasons := v_reasons || ('No login for ' || v_days || ' days');
  elsif v_days > 7 then v_score := v_score + 20; v_reasons := v_reasons || ('No login for ' || v_days || ' days'); end if;

  select coalesce(100.0 * count(*) filter (where a.present) / nullif(count(*), 0), 100) into v_att
    from public.sessions s
    join public.enrolments e on e.student_id = p_student_id and e.status in ('ACTIVE', 'EXAM_REGISTERED', 'RESULT_DECLARED', 'PROMOTED', 'BACKLOG')
    join public.batch_semesters bs on bs.id = s.batch_semester_id and bs.batch_id = e.batch_id
    left join public.attendance a on a.session_id = s.id and a.student_id = p_student_id
   where s.status = 'completed';
  if v_att < 50 then v_score := v_score + 30; v_reasons := v_reasons || ('Attendance ' || round(v_att) || '%');
  elsif v_att < 75 then v_score := v_score + 15; v_reasons := v_reasons || ('Attendance ' || round(v_att) || '%'); end if;

  select coalesce(avg(qa.score / nullif(qa.max_score, 0) * 100), 100) into v_quiz
    from public.quiz_attempts qa where qa.student_id = p_student_id and qa.submitted_at is not null;
  if v_quiz < 40 then v_score := v_score + 20; v_reasons := v_reasons || ('Quiz average ' || round(v_quiz) || '%'); end if;

  select count(*) into v_overdue
    from public.assignments a
    join public.enrolments e on e.student_id = p_student_id
    join public.subjects s on s.id = a.subject_id and s.program_id = e.program_id
    join public.semesters sm on sm.id = s.semester_id and sm.number <= e.current_semester
   where a.due_at < now() and not exists (select 1 from public.submissions sb where sb.assignment_id = a.id and sb.student_id = p_student_id);
  if v_overdue > 0 then v_score := v_score + least(10, v_overdue * 5); v_reasons := v_reasons || (v_overdue || ' overdue assignment(s)'); end if;

  return jsonb_build_object('score', least(v_score, 100),
    'level', case when v_score >= 60 then 'high' when v_score >= 30 then 'medium' else 'low' end,
    'reasons', to_jsonb(v_reasons));
end $$;

-- Batch form for dashboards and reports.
create or replace function public.dropout_risk_many(p_student_ids uuid[])
returns table (student_id uuid, score int, level text, reasons jsonb)
language sql stable security definer set search_path = public as $$
  select id, (r->>'score')::int, r->>'level', r->'reasons'
    from unnest(p_student_ids) id, lateral (select public.dropout_risk(id) r) x
   where lms.is_trusted_caller() or lms.is_staff();
$$;
grant execute on function public.dropout_risk_many(uuid[]) to authenticated;
