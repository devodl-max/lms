-- Stage 8 (v2): one question format everywhere — the faculty editor's (lib/faculty/questions.ts):
--   body.options = [{ key, text }], answer.correct = [key, ...]; true/false keys are 'true' / 'false'.
-- Seeded questions used { id, text } options and boolean true/false answers, which crashed the quiz player
-- and made every MCQ ungradable (the player sent option indexes).

update public.question_bank
   set body = jsonb_set(body, '{options}', (
         select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(o->>'key', o->>'id'), 'text', coalesce(o->>'text', o #>> '{}')) order by ord), '[]'::jsonb)
           from jsonb_array_elements(body->'options') with ordinality as t(o, ord)))
 where type = 'mcq' and jsonb_typeof(body->'options') = 'array';

update public.question_bank
   set body = jsonb_set(coalesce(body, '{}'::jsonb), '{options}', '[{"key":"true","text":"True"},{"key":"false","text":"False"}]'::jsonb),
       answer = jsonb_set(coalesce(answer, '{}'::jsonb), '{correct}', jsonb_build_array(lower(coalesce(answer->'correct'->>0, answer->>'correct', 'true'))))
 where type = 'true_false';

-- Grader: compare chosen keys as text (works for 'b', 'true', and any legacy boolean/number).
create or replace function public.grade_quiz_attempt(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_att record; v_quiz record; v_q record; v_score numeric := 0; v_max numeric := 0; v_given jsonb; v_correct jsonb; v_ok boolean; v_passed boolean;
        v_given_set text[]; v_correct_set text[];
begin
  select * into v_att from public.quiz_attempts where id = p_attempt_id;
  if not found then raise exception 'Attempt not found' using errcode = 'P0002'; end if;
  if v_att.student_id is distinct from auth.uid() and not lms.is_staff() and not lms.is_trusted_caller() then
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
    if v_given is not null and v_given <> 'null'::jsonb then
      if v_q.type in ('mcq', 'true_false') then
        v_given_set := case when jsonb_typeof(v_given) = 'array' then array(select lower(x) from jsonb_array_elements_text(v_given) x order by 1) else array[lower(v_given #>> '{}')] end;
        v_correct_set := case when jsonb_typeof(v_correct) = 'array' then array(select lower(x) from jsonb_array_elements_text(v_correct) x order by 1) else array[lower(v_correct #>> '{}')] end;
        v_ok := v_given_set = v_correct_set;
      elsif v_q.type = 'match' then
        v_ok := v_given = v_q.answer -> 'pairs';
      elsif v_q.type = 'short' then
        v_ok := lower(trim(v_given #>> '{}')) = any (select lower(trim(x)) from jsonb_array_elements_text(coalesce(v_correct, '[]'::jsonb)) x);
      end if;
    end if;
    if v_ok then v_score := v_score + v_q.marks; end if;
  end loop;
  v_passed := v_max > 0 and (v_score / v_max * 100) >= v_quiz.pass_percent;
  perform set_config('lms.grading', 'on', true);
  update public.quiz_attempts set score = v_score, max_score = v_max, submitted_at = now(), passed = v_passed where id = p_attempt_id;
  perform set_config('lms.grading', 'off', true);
  return jsonb_build_object('score', v_score, 'max', v_max, 'passed', v_passed);
end $$;
