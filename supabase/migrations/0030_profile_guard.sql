-- Stage 15/17 (v2): CRITICAL privilege escalation fix.
-- profiles_update_self (id = auth.uid()) with full column grants let ANY signed-in user — including a
-- self-registered applicant — PATCH their own row to roles = {super_admin}, or set mfa_enrolled / aadhaar_verified
-- to skip MFA and identity checks. Users keep editing their personal details; privileged columns are pinned.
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
  -- MFA status may change only in a session that has just completed a second factor.
  if new.mfa_enrolled is distinct from old.mfa_enrolled and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    new.mfa_enrolled := old.mfa_enrolled;
  end if;
  return new;
end $$;
drop trigger if exists profile_guard on public.profiles;
create trigger profile_guard before update on public.profiles for each row execute function lms.profile_guard();
