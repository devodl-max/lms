-- Stage 12 (v2): enforce "Max concurrent sessions / user" (platform_settings.session_limits.max_sessions),
-- which was stored but never applied. Called by the app right after every successful sign-in: the newest
-- `p_keep` sessions survive; older ones are deleted (their refresh tokens go with them, so those devices are
-- signed out at their next token refresh, within the access-token lifetime).
create or replace function public.prune_user_sessions(p_user_id uuid, p_keep int)
returns int language plpgsql security definer set search_path = public, auth as $$
declare v_n int;
begin
  if p_keep is null or p_keep < 1 then return 0; end if;
  with doomed as (
    select id from auth.sessions where user_id = p_user_id
     order by coalesce(refreshed_at, updated_at, created_at) desc offset p_keep
  )
  delete from auth.sessions s using doomed d where s.id = d.id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.prune_user_sessions(uuid, int) from public, anon, authenticated;
grant execute on function public.prune_user_sessions(uuid, int) to service_role;
