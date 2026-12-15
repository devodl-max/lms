-- 0024 was first applied to public.next_enrolment_id by mistake; the enrolment function calls lms.next_enrolment_id.
-- Re-create it in lms (same body as the corrected 0024) and drop the stray public copy.
create or replace function lms.next_enrolment_id(p_program_code text, p_year int)
returns text language plpgsql security definer set search_path = public as $$
declare v_pattern text; v_key text := 'enr:' || p_program_code || ':' || p_year; v_seq bigint; v_out text; v_tries int := 0;
begin
  select trim(both '"' from value::text) into v_pattern from public.platform_settings where key = 'enrolment_id_pattern';
  v_pattern := coalesce(v_pattern, 'SSU/OL/{PROGRAM}/{YEAR}/{SEQ:4}');
  insert into lms.counters(key, value)
    select v_key, count(*) from public.enrolments e join public.programs p on p.id = e.program_id
     where p.code = p_program_code and extract(year from e.created_at) = p_year
  on conflict (key) do nothing;
  loop
    update lms.counters set value = value + 1 where key = v_key returning value into v_seq;
    v_out := replace(replace(v_pattern, '{PROGRAM}', p_program_code), '{YEAR}', p_year::text);
    v_out := regexp_replace(v_out, '\{SEQ:(\d+)\}', lpad(v_seq::text, coalesce(substring(v_out from '\{SEQ:(\d+)\}')::int, 4), '0'));
    exit when not exists (select 1 from public.enrolments where enrolment_id = v_out);
    v_tries := v_tries + 1;
    if v_tries > 10000 then raise exception 'Could not allocate an enrolment ID for % %', p_program_code, p_year; end if;
  end loop;
  return v_out;
end $$;
drop function if exists public.next_enrolment_id(text, int);
