-- Learner lifecycle v3: promotion opens the next semester; degree certificates need approval before release.

-- 1. Degree / provisional certificates are issued "pending approval" and released by a second person
--    (Controller of Examinations / Registrar = super admin, or another admin than the issuer). Until then the learner
--    cannot see or download it and the QR does not verify. Marksheets and earlier certificates stay approved.
alter table public.certificates add column if not exists status text not null default 'approved';
alter table public.certificates drop constraint if exists certificates_status_check;
alter table public.certificates add constraint certificates_status_check check (status in ('pending_approval', 'approved'));
alter table public.certificates add column if not exists approved_at timestamptz;
alter table public.certificates add column if not exists approved_by uuid references public.profiles(id);
update public.certificates set approved_at = coalesce(approved_at, issued_at) where status = 'approved' and approved_at is null;

-- Learners read only released certificates (admins keep admin_all).
drop policy if exists "pending certificates hidden from learners" on public.certificates;
create policy "pending certificates hidden from learners" on public.certificates as restrictive for select to authenticated
  using (status = 'approved' or lms.is_admin());

create or replace function public.verify_certificate(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when c.id is null then jsonb_build_object('valid', false)
    when not c.valid then jsonb_build_object('valid', false, 'revoked', true, 'type', c.type, 'revoked_at', c.revoked_at, 'replaced', c.replaced_by is not null)
    -- Issued but not yet approved: not a valid document yet; no personal details.
    when c.status <> 'approved' then jsonb_build_object('valid', false, 'pending', true, 'type', c.type)
    else jsonb_build_object('valid', true, 'type', c.type, 'name', p.full_name, 'program', pr.name, 'enrolment_id', e.enrolment_id,
       'issued_at', coalesce(c.approved_at, c.issued_at), 'sha256', c.sha256, 'batch', b.intake_label) end
  from (select p_token as t) x
  left join public.certificates c on c.qr_token = x.t
  left join public.enrolments e on e.id = c.enrolment_id
  left join public.profiles p on p.id = e.student_id
  left join public.programs pr on pr.id = e.program_id
  left join public.batches b on b.id = e.batch_id;
$$;

-- 2. Promotion opens the next semester for the batch: if the batch-semester row is missing it is created
--    (dates follow the previous semester), so promoted learners immediately see the next semester's courses.
create or replace function public.run_promotion(p_batch_semester_id uuid, p_actor uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare bs record; e record; sr record; promo jsonb; dues boolean; n int := 0; dur int; next_sem uuid; promoted int := 0;
begin
  select x.*, b.program_id, sem.number as sem_no into bs from public.batch_semesters x join public.batches b on b.id = x.batch_id join public.semesters sem on sem.id = x.semester_id where x.id = p_batch_semester_id;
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
        promoted := promoted + 1;
      end if;
    else
      perform public.transition_enrolment(e.id, 'BACKLOG', case when dues then 'Fee dues pending' else 'Backlogs: ' || sr.backlogs end, p_actor);
    end if;
    n := n + 1;
  end loop;
  if promoted > 0 then
    select id into next_sem from public.semesters where program_id = bs.program_id and number = bs.sem_no + 1;
    if next_sem is not null then
      insert into public.batch_semesters(batch_id, semester_id, start_date, end_date)
        values (bs.batch_id, next_sem, greatest(bs.end_date + 1, current_date), greatest(bs.end_date + 1, current_date) + interval '6 months' - interval '1 day')
        on conflict (batch_id, semester_id) do nothing;
    end if;
  end if;
  return n;
end $$;

-- 3. Templates for the lifecycle messages (sent by the promotion and certificate actions).
insert into public.notification_templates(key, subject, body, sms, channels) values
 ('semester_promoted', 'Promoted to semester {{semester}}',
  E'Dear {{name}}, congratulations! You have passed semester {{previous}} and are promoted to semester {{semester}} of {{program}}.\n\nYour semester {{semester}} courses are now open in My Subjects.',
  'SSU: Promoted to semester {{semester}}. New courses are open in My Subjects.', '{dashboard,email,sms}'),
 ('semester_backlog', 'Semester {{semester}} result: backlog',
  E'Dear {{name}}, your semester {{semester}} result has {{backlogs}} backlog subject(s){{dues}}. Register for the backlog / supplementary exam from Exams, and talk to your mentor for a study plan.',
  'SSU: Semester {{semester}} backlog. Register for the backlog exam from your dashboard.', '{dashboard,email,sms}'),
 ('degree_eligible', 'You have completed {{program}}',
  E'Dear {{name}}, you have passed all semesters of {{program}}. Your degree certificate will be issued after approval by the Controller of Examinations; you will receive an email when it is ready to download.',
  'SSU: All semesters passed. Degree certificate after approval; watch your email.', '{dashboard,email,sms}'),
 ('certificate_pending_approval', 'Certificate awaiting approval – {{student}}',
  E'A {{type}} certificate for {{student}} ({{enrolment_id}}) was issued by {{issuer}} and is awaiting your approval in Results → Degrees & alumni.',
  null, '{dashboard,email}')
on conflict (key) do update set subject = excluded.subject, body = excluded.body, sms = excluded.sms, channels = excluded.channels;

update public.notification_templates
  set subject = 'Your {{type}} certificate is ready',
      body = E'Dear {{name}}, your {{type}} certificate has been approved and is ready to download from Certificates in your dashboard.\n\nAnyone can verify it at {{url}}.',
      sms = 'SSU: your {{type}} certificate is approved. Download it from your dashboard.'
  where key = 'certificate_issued';

-- Learners sign in with the login ID (email) and password from the admissions portal.
update public.notification_templates
  set body = 'Dear {{name}}, welcome! Your enrolment ID is {{enrolment_id}}. Sign in at the Student tab of the login page with your login ID {{email}} and the password from the admissions portal (or use Forgot password).'
  where key = 'welcome';
