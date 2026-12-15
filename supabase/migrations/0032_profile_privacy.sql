-- Stage 17 (v2): personal data is need-to-know.
-- * profiles_select let every learner read classmates' full rows (email, mobile, dob, address, aadhaar_ref) and let
--   every staff role (incl. evaluators, who mark blind) read every profile.
--   Now: raw profiles → self, admins, and faculty/mentors for their own learners. Everyone else uses `directory`:
--   name / photo / roles of people you share a class, group, mentor or subject with, plus contact details of staff only.
-- * exam_attempts were readable by every staff role, letting an evaluator link a script to a learner over the API.
-- * mentor_interactions (the UGC mentor log) were writable by the learner they describe. Learners now read only.

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or lms.is_admin()
  or (lms.has_any_role(array['faculty', 'mentor']::public.user_role[]) and id in (select lms.visible_profile_ids())));

create or replace view public.directory as
  select p.id, p.full_name, p.photo_url, p.roles,
         case when p.roles && array['faculty','mentor','admin','super_admin']::public.user_role[] then p.email end as email,
         case when p.roles && array['faculty','mentor','admin','super_admin']::public.user_role[] then p.mobile end as mobile
    from public.profiles p
   where p.id in (select lms.visible_profile_ids()) or lms.is_staff();
revoke all on public.directory from anon;
grant select on public.directory to authenticated;

drop policy if exists exam_attempts_own on public.exam_attempts;
create policy exam_attempts_own on public.exam_attempts for select to authenticated using (
  student_id = auth.uid() or lms.is_admin() or lms.has_role('proctor')
  or exam_id in (select ex.id from public.exams ex where ex.subject_id in (select lms.faculty_subject_ids())));

drop policy if exists mentor_interactions_rw on public.mentor_interactions;
create policy mentor_interactions_mentor on public.mentor_interactions for all to authenticated
  using (mentor_id = auth.uid()) with check (mentor_id = auth.uid() and student_id in (select lms.mentee_ids()));
create policy mentor_interactions_learner_read on public.mentor_interactions for select to authenticated using (student_id = auth.uid());
