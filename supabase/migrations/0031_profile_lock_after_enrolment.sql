-- Stage 15 (v2): date of birth and category decide eligibility and fees, and print on certificates; once a learner
-- is enrolled they are changed by the OL Cell (with evidence), not self-edited.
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
