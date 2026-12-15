-- SSU ODL LMS — 0003: Row-Level Security on every table
set check_function_bodies = off;
-- Service role (used by server actions for admin / system operations) bypasses RLS.
-- Policies below express what each *role* can see when querying with its own JWT.

-- Enable RLS everywhere + admin-all policy on every table
do $$
declare t text;
begin
  for t in select table_name from information_schema.tables
           where table_schema='public' and table_type='BASE TABLE' and table_name <> '_migrations'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (lms.is_admin()) with check (lms.is_admin())', t);
  end loop;
end $$;

-- helper: profile ids visible to the current user (self, my faculty, my mentor, group peers, my mentees, my students)
create or replace function lms.visible_profile_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select auth.uid()
  union select faculty_id from public.subject_faculty where subject_id in (select lms.my_subject_ids())
  union select mentor_id from public.mentor_assignments where student_id = auth.uid() and active
  union select gm2.user_id from public.group_members gm1 join public.group_members gm2 on gm1.group_id = gm2.group_id where gm1.user_id = auth.uid()
  union select lms.mentee_ids()
  union select e.student_id from public.enrolments e
        join public.subject_faculty sf on sf.faculty_id = auth.uid() and (sf.batch_id is null or sf.batch_id = e.batch_id)
        join public.subjects s on s.id = sf.subject_id and s.program_id = e.program_id
  union select id from public.profiles where lms.is_staff() and (roles && array['faculty','mentor','admin','super_admin','evaluator','proctor']::public.user_role[]);
$$;

-- ---------- profiles ----------
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or lms.is_staff() or id in (select lms.visible_profile_ids()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_insert_self on public.profiles for insert to authenticated
  with check (id = auth.uid());

-- ---------- academic structure (read for all signed-in; public programs for apply page) ----------
create policy programs_public_read on public.programs for select to anon, authenticated using (active or lms.is_staff());
create policy batches_read on public.batches for select to anon, authenticated using (true);
create policy semesters_read on public.semesters for select to authenticated using (true);
create policy batch_semesters_read on public.batch_semesters for select to authenticated using (true);
create policy subjects_read on public.subjects for select to authenticated using (true);
create policy subject_faculty_read on public.subject_faculty for select to authenticated using (true);
create policy academic_calendar_read on public.academic_calendar for select to authenticated using (true);
create policy fee_heads_read on public.fee_heads for select to anon, authenticated using (true);

-- ---------- curriculum content ----------
create policy modules_read on public.modules for select to authenticated
  using (subject_id in (select lms.my_subject_ids()) or lms.is_staff());
create policy modules_faculty_write on public.modules for all to authenticated
  using (subject_id in (select lms.faculty_subject_ids())) with check (subject_id in (select lms.faculty_subject_ids()));

create policy chapters_read on public.chapters for select to authenticated
  using (module_id in (select id from public.modules where subject_id in (select lms.my_subject_ids())) or lms.is_staff());
create policy chapters_faculty_write on public.chapters for all to authenticated
  using (module_id in (select id from public.modules where subject_id in (select lms.faculty_subject_ids())))
  with check (module_id in (select id from public.modules where subject_id in (select lms.faculty_subject_ids())));

create policy content_items_read on public.content_items for select to authenticated
  using (deleted_at is null and (lms.is_staff() or (published_at is not null and chapter_id in
    (select c.id from public.chapters c join public.modules m on m.id = c.module_id where m.subject_id in (select lms.my_subject_ids())))));
create policy content_items_faculty_write on public.content_items for all to authenticated
  using (chapter_id in (select c.id from public.chapters c join public.modules m on m.id = c.module_id where m.subject_id in (select lms.faculty_subject_ids())))
  with check (chapter_id in (select c.id from public.chapters c join public.modules m on m.id = c.module_id where m.subject_id in (select lms.faculty_subject_ids())));

create policy content_versions_staff on public.content_versions for all to authenticated using (lms.is_staff()) with check (lms.is_staff());

create policy question_bank_faculty on public.question_bank for all to authenticated
  using (subject_id in (select lms.faculty_subject_ids()) or lms.has_role('evaluator'))
  with check (subject_id in (select lms.faculty_subject_ids()));

create policy quizzes_read on public.quizzes for select to authenticated
  using (lms.is_staff() or (published and coalesce(subject_id, (select m.subject_id from public.chapters c join public.modules m on m.id=c.module_id where c.id = quizzes.chapter_id)) in (select lms.my_subject_ids())));
create policy quizzes_faculty_write on public.quizzes for all to authenticated
  using (coalesce(subject_id, (select m.subject_id from public.chapters c join public.modules m on m.id=c.module_id where c.id = quizzes.chapter_id)) in (select lms.faculty_subject_ids()))
  with check (coalesce(subject_id, (select m.subject_id from public.chapters c join public.modules m on m.id=c.module_id where c.id = quizzes.chapter_id)) in (select lms.faculty_subject_ids()));

create policy quiz_attempts_own on public.quiz_attempts for all to authenticated
  using (student_id = auth.uid() or lms.is_staff()) with check (student_id = auth.uid());

create policy assignments_read on public.assignments for select to authenticated
  using (lms.is_staff() or subject_id in (select lms.my_subject_ids()));
create policy assignments_faculty_write on public.assignments for all to authenticated
  using (subject_id in (select lms.faculty_subject_ids())) with check (subject_id in (select lms.faculty_subject_ids()));

create policy submissions_own on public.submissions for all to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy submissions_faculty on public.submissions for all to authenticated
  using (assignment_id in (select id from public.assignments where subject_id in (select lms.faculty_subject_ids())) or lms.has_role('evaluator') or student_id in (select lms.mentee_ids()));

-- ---------- admissions ----------
create policy applications_own on public.applications for select to authenticated using (user_id = auth.uid() or lms.is_staff());
create policy applications_own_update on public.applications for update to authenticated using (user_id = auth.uid() and status in ('DRAFT','APPLICANT')) with check (user_id = auth.uid());
create policy application_documents_own on public.application_documents for select to authenticated
  using (lms.is_staff() or application_id in (select id from public.applications where user_id = auth.uid()));

-- ---------- enrolment & people ----------
create policy enrolments_read on public.enrolments for select to authenticated
  using (student_id = auth.uid() or lms.is_staff());
create policy status_transitions_read on public.status_transitions for select to authenticated
  using (lms.is_staff() or entity_id in (select lms.my_enrolment_ids()) or entity_id in (select id from public.applications where user_id = auth.uid()));

create policy mentor_assignments_read on public.mentor_assignments for select to authenticated
  using (mentor_id = auth.uid() or student_id = auth.uid() or lms.is_staff());
create policy mentor_interactions_rw on public.mentor_interactions for all to authenticated
  using (mentor_id = auth.uid() or student_id = auth.uid() or lms.is_admin()) with check (mentor_id = auth.uid());

create policy groups_read on public.groups for select to authenticated
  using (lms.is_staff() or id in (select group_id from public.group_members where user_id = auth.uid()) or type = 'community');
create policy groups_staff_write on public.groups for all to authenticated using (lms.is_staff()) with check (lms.is_staff());
create policy group_members_read on public.group_members for select to authenticated
  using (lms.is_staff() or group_id in (select group_id from public.group_members gm where gm.user_id = auth.uid()));
create policy group_members_join_community on public.group_members for insert to authenticated
  with check (user_id = auth.uid() and group_id in (select id from public.groups where type = 'community'));
create policy group_members_staff on public.group_members for all to authenticated using (lms.is_staff()) with check (lms.is_staff());

-- ---------- timetable & sessions ----------
create policy timetable_read on public.timetable_templates for select to authenticated using (true);
create policy sessions_read on public.sessions for select to authenticated
  using (lms.is_staff() or batch_semester_id in (select bs.id from public.batch_semesters bs where bs.batch_id in (select lms.my_batch_ids())));
create policy sessions_faculty_update on public.sessions for update to authenticated
  using (faculty_id = auth.uid()) with check (faculty_id = auth.uid());
create policy attendance_read on public.attendance for select to authenticated
  using (student_id = auth.uid() or lms.is_staff());
create policy attendance_faculty_write on public.attendance for all to authenticated
  using (session_id in (select id from public.sessions where faculty_id = auth.uid()))
  with check (session_id in (select id from public.sessions where faculty_id = auth.uid()));
create policy session_chat_rw on public.session_chat for all to authenticated
  using (session_id in (select id from public.sessions)) with check (user_id = auth.uid());

-- ---------- exams ----------
create policy exam_schedules_read on public.exam_schedules for select to authenticated using (true);
create policy exams_read on public.exams for select to authenticated using (true);
create policy papers_faculty on public.papers for all to authenticated
  using (subject_id in (select lms.faculty_subject_ids()) or lms.has_any_role(array['evaluator','proctor']::public.user_role[]))
  with check (subject_id in (select lms.faculty_subject_ids()));
create policy exam_registrations_own on public.exam_registrations for select to authenticated
  using (student_id = auth.uid() or lms.is_staff());
create policy exam_attempts_own on public.exam_attempts for select to authenticated
  using (student_id = auth.uid() or lms.is_staff());
create policy exam_attempts_own_update on public.exam_attempts for update to authenticated
  using (student_id = auth.uid() and status in ('not_started','in_progress')) with check (student_id = auth.uid());
create policy exam_attempts_proctor_update on public.exam_attempts for update to authenticated
  using (lms.has_role('proctor')) with check (lms.has_role('proctor'));
create policy evaluations_evaluator on public.evaluations for all to authenticated
  using (evaluator_id = auth.uid() or moderated_by = auth.uid() or lms.has_role('faculty'))
  with check (evaluator_id = auth.uid() or lms.has_role('faculty'));
create policy evaluations_student_read on public.evaluations for select to authenticated
  using (exam_attempt_id in (select id from public.exam_attempts where student_id = auth.uid()) and status in ('moderated','re_evaluation'));

create policy results_read on public.results for select to authenticated
  using (lms.is_staff() or (published and enrolment_id in (select lms.my_enrolment_ids())));
create policy semester_results_read on public.semester_results for select to authenticated
  using (lms.is_staff() or (published_at is not null and enrolment_id in (select lms.my_enrolment_ids())));
create policy certificates_read on public.certificates for select to authenticated
  using (lms.is_staff() or enrolment_id in (select lms.my_enrolment_ids()));

create policy proctoring_sessions_read on public.proctoring_sessions for select to authenticated
  using (lms.has_any_role(array['proctor','faculty','evaluator']::public.user_role[]));
create policy proctoring_sessions_proctor on public.proctoring_sessions for update to authenticated
  using (lms.has_role('proctor')) with check (lms.has_role('proctor'));

-- ---------- money ----------
create policy invoices_own on public.invoices for select to authenticated using (student_id = auth.uid() or lms.is_staff());
create policy payments_own on public.payments for select to authenticated using (student_id = auth.uid() or lms.is_staff());
create policy refunds_own on public.refunds for select to authenticated using (student_id = auth.uid() or lms.is_staff());
create policy refunds_request on public.refunds for insert to authenticated with check (student_id = auth.uid());

-- ---------- platform ----------
create policy announcements_read on public.announcements for select to authenticated
  using (sent_at is not null and (scope = 'global'
    or (scope = 'program' and program_id in (select lms.my_program_ids()))
    or (scope = 'batch' and batch_id in (select lms.my_batch_ids()))
    or (scope = 'subject' and subject_id in (select lms.my_subject_ids()))
    or lms.is_staff()));
create policy announcements_staff_write on public.announcements for all to authenticated using (lms.is_staff()) with check (created_by = auth.uid());

create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notification_templates_read on public.notification_templates for select to authenticated using (true);

create policy forum_threads_read on public.forum_threads for select to authenticated
  using (lms.is_staff() or subject_id in (select lms.my_subject_ids()) or group_id in (select group_id from public.group_members where user_id = auth.uid()));
create policy forum_threads_insert on public.forum_threads for insert to authenticated
  with check (author_id = auth.uid() and (lms.is_staff() or subject_id in (select lms.my_subject_ids()) or group_id in (select group_id from public.group_members where user_id = auth.uid())));
create policy forum_threads_update on public.forum_threads for update to authenticated
  using (author_id = auth.uid() or lms.is_staff());
create policy forum_posts_read on public.forum_posts for select to authenticated
  using (thread_id in (select id from public.forum_threads));
create policy forum_posts_insert on public.forum_posts for insert to authenticated with check (author_id = auth.uid());
create policy forum_posts_update on public.forum_posts for update to authenticated using (author_id = auth.uid() or lms.is_staff());

create policy chat_read on public.chat_messages for select to authenticated
  using (lms.is_staff() or sender_id = auth.uid()
    or room like 'dm:%' || auth.uid()::text || '%'
    or (room like 'group:%' and substr(room, 7)::uuid in (select group_id from public.group_members where user_id = auth.uid()))
    or (room like 'content:%' and substr(room, 9)::uuid in (select id from public.content_items))
    or (room like 'mentor:%' and substr(room, 8)::uuid in (select mentor_id from public.mentor_assignments where student_id = auth.uid())));
create policy chat_insert on public.chat_messages for insert to authenticated with check (sender_id = auth.uid());

create policy journals_own on public.journals for all to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy journals_faculty on public.journals for select to authenticated
  using (shared_with_faculty and (subject_id in (select lms.faculty_subject_ids()) or student_id in (select lms.mentee_ids())));

create policy wikis_members on public.wikis for all to authenticated
  using (lms.is_staff() or group_id in (select group_id from public.group_members where user_id = auth.uid()))
  with check (group_id in (select group_id from public.group_members where user_id = auth.uid()) or lms.is_staff());
create policy wiki_revisions_members on public.wiki_revisions for all to authenticated
  using (wiki_id in (select id from public.wikis)) with check (edited_by = auth.uid());

create policy content_feedback_own on public.content_feedback for all to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy content_feedback_staff on public.content_feedback for select to authenticated using (lms.is_staff());
create policy content_progress_own on public.content_progress for all to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy content_progress_staff on public.content_progress for select to authenticated using (lms.is_staff());
create policy chapter_unlocks_read on public.chapter_unlocks for select to authenticated using (student_id = auth.uid() or lms.is_staff());
create policy chapter_unlocks_faculty on public.chapter_unlocks for insert to authenticated with check (lms.is_staff());

create policy activity_logs_insert on public.activity_logs for insert to authenticated with check (user_id = auth.uid());
create policy activity_logs_self on public.activity_logs for select to authenticated using (user_id = auth.uid());
create policy activity_logs_faculty on public.activity_logs for select to authenticated
  using (lms.has_any_role(array['faculty','mentor']::public.user_role[]) and user_id in (select lms.visible_profile_ids()));

create policy compliance_documents_read on public.compliance_documents for select to anon, authenticated using (true);
create policy help_articles_read on public.help_articles for select to anon, authenticated using (true);
create policy data_retention_read on public.data_retention for select to authenticated using (true);
create policy platform_settings_read on public.platform_settings for select to anon, authenticated using (key not like 'secret_%');

create policy support_tickets_own on public.support_tickets for all to authenticated
  using (user_id = auth.uid() or assigned_to = auth.uid()) with check (user_id = auth.uid());
create policy feedback_forms_own on public.feedback_forms for all to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy feedback_forms_faculty on public.feedback_forms for select to authenticated using (lms.is_staff());
create policy course_reviews_staff on public.course_reviews for all to authenticated using (lms.is_staff()) with check (lms.is_staff());
create policy badges_read on public.badges for select to authenticated using (student_id = auth.uid() or lms.is_staff());
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- otp_codes, api_keys: service role only (admin_all also applies for admins)
