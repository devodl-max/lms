-- SSU ODL LMS — 0006: fix "infinite recursion detected in policy for relation group_members".
-- The group_members SELECT policy queried group_members itself, and groups / forum_threads / wikis /
-- chat_messages policies queried group_members, so every student query on those tables failed.
-- A security-definer helper reads memberships without re-entering RLS.
set check_function_bodies = off;

create or replace function lms.my_group_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select group_id from public.group_members where user_id = auth.uid();
$$;
grant execute on function lms.my_group_ids() to authenticated;

-- groups
drop policy if exists groups_read on public.groups;
create policy groups_read on public.groups for select to authenticated
  using (lms.is_staff() or type = 'community' or id in (select lms.my_group_ids()));

-- group_members
drop policy if exists group_members_read on public.group_members;
create policy group_members_read on public.group_members for select to authenticated
  using (lms.is_staff() or user_id = auth.uid() or group_id in (select lms.my_group_ids()));

drop policy if exists group_members_join_community on public.group_members;
create policy group_members_join_community on public.group_members for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.groups g where g.id = group_id and g.type = 'community'));

-- forum threads
drop policy if exists forum_threads_read on public.forum_threads;
create policy forum_threads_read on public.forum_threads for select to authenticated
  using (lms.is_staff() or subject_id in (select lms.my_subject_ids()) or group_id in (select lms.my_group_ids()));

drop policy if exists forum_threads_insert on public.forum_threads;
create policy forum_threads_insert on public.forum_threads for insert to authenticated
  with check (author_id = auth.uid() and (lms.is_staff() or subject_id in (select lms.my_subject_ids()) or group_id in (select lms.my_group_ids())));

-- wikis
drop policy if exists wikis_members on public.wikis;
create policy wikis_members on public.wikis for all to authenticated
  using (lms.is_staff() or group_id in (select lms.my_group_ids()))
  with check (lms.is_staff() or group_id in (select lms.my_group_ids()));

-- chat
drop policy if exists chat_read on public.chat_messages;
create policy chat_read on public.chat_messages for select to authenticated
  using (lms.is_staff() or sender_id = auth.uid()
    or room like 'dm:%' || auth.uid()::text || '%'
    or (room like 'group:%' and substr(room, 7) in (select g::text from lms.my_group_ids() g))
    or (room like 'content:%' and substr(room, 9) in (select ci.id::text from public.content_items ci))
    or (room like 'mentor:%' and substr(room, 8) in (select ma.mentor_id::text from public.mentor_assignments ma where ma.student_id = auth.uid())));

-- visible_profile_ids used group_members directly; it is security definer, but route it through the helper for clarity.
create or replace function lms.visible_profile_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select auth.uid()
  union select faculty_id from public.subject_faculty where subject_id in (select lms.my_subject_ids())
  union select mentor_id from public.mentor_assignments where student_id = auth.uid() and active
  union select gm.user_id from public.group_members gm where gm.group_id in (select lms.my_group_ids())
  union select lms.mentee_ids()
  union select e.student_id from public.enrolments e
        join public.subject_faculty sf on sf.faculty_id = auth.uid() and (sf.batch_id is null or sf.batch_id = e.batch_id)
        join public.subjects s on s.id = sf.subject_id and s.program_id = e.program_id
  union select id from public.profiles where lms.is_staff() and (roles && array['faculty','mentor','admin','super_admin','evaluator','proctor']::public.user_role[]);
$$;
