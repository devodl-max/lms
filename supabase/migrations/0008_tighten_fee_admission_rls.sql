-- SSU ODL LMS — 0008: least-privilege for money and admissions data.
-- Previously any staff role (faculty, evaluator, proctor, mentor) could read every invoice, payment,
-- refund, application and applicant document. Admins keep full access through the admin_all policy;
-- mentors see fee data for their own mentees only; students/applicants see their own rows.
set check_function_bodies = off;

drop policy if exists invoices_own on public.invoices;
create policy invoices_own on public.invoices for select to authenticated
  using (student_id = auth.uid() or student_id in (select lms.mentee_ids()));

drop policy if exists payments_own on public.payments;
create policy payments_own on public.payments for select to authenticated
  using (student_id = auth.uid() or student_id in (select lms.mentee_ids()));

drop policy if exists refunds_own on public.refunds;
create policy refunds_own on public.refunds for select to authenticated
  using (student_id = auth.uid());

drop policy if exists applications_own on public.applications;
create policy applications_own on public.applications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists application_documents_own on public.application_documents;
create policy application_documents_own on public.application_documents for select to authenticated
  using (application_id in (select id from public.applications where user_id = auth.uid()));
