-- DigiLocker sign-in state (PKCE code verifier, redirect URI) between "Continue to DigiLocker" and the callback.
-- It lived in server memory, which breaks on Vercel: the redirect out and the callback can land on different
-- instances. Rows are short-lived, readable only with the service role (RLS on, no policies), and deleted on use.
create table if not exists public.identity_sessions (
  ref text primary key,
  application_id uuid not null references public.applications(id) on delete cascade,
  provider text not null,
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes'
);
create index if not exists identity_sessions_app_idx on public.identity_sessions (application_id);
alter table public.identity_sessions enable row level security;
revoke all on public.identity_sessions from anon, authenticated;
