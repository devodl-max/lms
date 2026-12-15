-- Stage 6 (v2): learning-path integrity.
-- 1. chapter_unlocked(): a student may only ask about themselves; "no quiz on the previous chapter" now
--    requires ALL of its content (was: any one item), matching the wording shown to students.
-- 2. chapters_unlocked(subject): one call for a whole subject instead of one RPC per chapter.
-- 3. content_progress guard: students cannot record progress in a locked chapter, and a video only counts
--    as completed after real watch time (60% of its length) — progress rows are writable over the API,
--    so this is enforced in the database, not only in server actions.
-- 4. Seeded sample videos point at a 10:34 test stream; their duration is corrected so completion is reachable.

create or replace function public.chapter_unlocked(p_chapter_id uuid, p_student_id uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare ch record; sid uuid; passed boolean; rule text;
begin
  sid := case when p_student_id is not null and p_student_id <> auth.uid() and not lms.is_staff() and auth.role() <> 'service_role'
              then auth.uid() else coalesce(p_student_id, auth.uid()) end;
  select * into ch from public.chapters where id = p_chapter_id;
  if not found then return false; end if;
  if ch.prerequisite_chapter_id is null then return true; end if;
  if exists (select 1 from public.chapter_unlocks where chapter_id = p_chapter_id and student_id = sid) then return true; end if;
  rule := coalesce(ch.unlock_rule->>'type', 'prev_quiz_passed');
  if rule = 'none' then return true; end if;
  if rule = 'prev_quiz_passed' then
    select bool_or(coalesce(qa.passed, false)) into passed from public.quizzes q
      left join public.quiz_attempts qa on qa.quiz_id = q.id and qa.student_id = sid
     where q.chapter_id = ch.prerequisite_chapter_id and q.published and not q.is_embedded_in_video;
    if passed is not null then return passed; end if;
    rule := 'prev_content_completed'; -- no quiz on the previous chapter: fall through to content completion
  end if;
  if rule = 'prev_content_completed' then
    return not exists (select 1 from public.content_items ci
      where ci.chapter_id = ch.prerequisite_chapter_id and ci.published_at is not null and ci.deleted_at is null
        and not exists (select 1 from public.content_progress cp where cp.content_item_id = ci.id and cp.student_id = sid and cp.completed));
  end if;
  return true;
end $$;

create or replace function public.chapters_unlocked(p_subject_id uuid)
returns table (chapter_id uuid, unlocked boolean) language sql stable security definer set search_path = public as $$
  select c.id, public.chapter_unlocked(c.id, auth.uid())
    from public.chapters c join public.modules m on m.id = c.module_id
   where m.subject_id = p_subject_id
     and (lms.is_staff() or p_subject_id in (select lms.my_subject_ids()));
$$;
grant execute on function public.chapters_unlocked(uuid) to authenticated;

create or replace function lms.content_progress_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare it record;
begin
  -- Staff tools and the service role are trusted; only learners' own writes are checked.
  if auth.role() = 'service_role' or lms.is_staff() then return new; end if;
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

drop trigger if exists content_progress_guard on public.content_progress;
create trigger content_progress_guard before insert or update on public.content_progress
  for each row execute function lms.content_progress_guard();

update public.content_items set duration_seconds = 634
 where type = 'video' and primary_url = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' and duration_seconds = 1800;
