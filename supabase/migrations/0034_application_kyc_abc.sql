-- Application module v3: DigiLocker eKYC (mandatory), ABC / APAAR ID, entrance tests and work experience.
-- The Aadhaar number is still never stored: `kyc` keeps only what DigiLocker returns about the person
-- (name, DOB, gender, address) plus when and how it was verified; `aadhaar_ref` stays an opaque token.
alter table public.applications
  add column if not exists abc_id text,
  add column if not exists entrance_tests jsonb not null default '[]'::jsonb,
  add column if not exists work_experience jsonb not null default '[]'::jsonb,
  add column if not exists kyc jsonb;

alter table public.applications drop constraint if exists applications_abc_id_format;
alter table public.applications add constraint applications_abc_id_format check (abc_id is null or abc_id ~ '^\d{12}$');
create index if not exists applications_abc_id_idx on public.applications (abc_id) where abc_id is not null;

alter table public.profiles add column if not exists abc_id text;
alter table public.profiles drop constraint if exists profiles_abc_id_format;
alter table public.profiles add constraint profiles_abc_id_format check (abc_id is null or abc_id ~ '^\d{12}$');

-- Students cannot change their own ABC ID (credits are pushed to it); admins can.
create or replace function lms.profile_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lms.is_trusted_caller() or lms.is_admin() then return new; end if;
  new.id := old.id;
  new.roles := old.roles;
  new.is_active := old.is_active;
  new.email := old.email;
  new.aadhaar_verified := old.aadhaar_verified;
  new.aadhaar_ref := old.aadhaar_ref;
  new.identity_provider := old.identity_provider;
  new.abc_id := old.abc_id;
  new.created_at := old.created_at;
  if new.mfa_enrolled is distinct from old.mfa_enrolled and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    new.mfa_enrolled := old.mfa_enrolled;
  end if;
  if exists (select 1 from public.enrolments where student_id = old.id) then
    new.dob := old.dob;
    new.category := old.category;
  end if;
  return new;
end $$;

-- Enrolment now carries the ABC ID onto the student profile.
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
    aadhaar_verified = a.aadhaar_verified, aadhaar_ref = coalesce(aadhaar_ref, a.aadhaar_ref),
    abc_id = coalesce(a.abc_id, abc_id)
    where id = a.user_id;
  perform public.transition_application(p_application_id, 'ENROLLED', 'Fee paid, enrolment created ' || eid, p_actor);
  perform public.assign_mentor(a.user_id, a.batch_id);
  insert into public.groups(name, type, batch_id) select p.code || ' ' || b.intake_label, 'batch', b.id
    where not exists (select 1 from public.groups where type='batch' and batch_id = b.id);
  insert into public.group_members(group_id, user_id) select id, a.user_id from public.groups where type='batch' and batch_id = b.id on conflict do nothing;
  if b.start_date <= current_date then perform public.transition_enrolment(enr, 'ACTIVE', 'Batch already started', p_actor); end if;
  return enr;
end $$;
