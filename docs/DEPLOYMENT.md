# Deployment — Vercel + Supabase Cloud

The platform is a stateless Next.js app (Vercel) in front of one Supabase project (Postgres + Auth + Storage + Edge Functions) in **ap-south-1 (Mumbai)**. Everything below was executed against project `tqfgtiliwbmmfuqwpzgy` during the build; repeat for a new project by swapping the ref and keys.

## 1. Supabase project

1. Create a project in region **ap-south-1**. Note the project ref, publishable key, secret key and database password.
2. Put them in the repo root `.env` (see `.env.example`). `DATABASE_URL` must percent-encode special characters in the password (`@` → `%40`).
3. Apply the schema: `pnpm db:migrate` (runs `supabase/migrations/*.sql` through `scripts/migrate.mjs`; idempotent, tracked in `public._migrations`).
4. Seed demo data (optional in production): `pnpm db:seed`.
5. Deploy Edge Functions: `pnpm functions:deploy` (uses `SUPABASE_ACCESS_TOKEN`). Then set secrets in the dashboard or via CLI: `JOB_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `MS_*`, etc. See `supabase/functions/README.md` for cron schedules.

### Dashboard settings that cannot be scripted

| Setting | Where | Value |
|---|---|---|
| Site URL | Authentication → URL Configuration | `https://<your-vercel-domain>` |
| Redirect URLs | same | `https://<domain>/auth/callback`, `http://localhost:3100/auth/callback` |
| Google provider | Authentication → Providers → Google | Enable; paste OAuth Client ID/Secret from Google Cloud Console (OAuth consent screen: Internal for the `srisriuniversity.edu.in` Workspace; authorised redirect URI = the Supabase callback URL shown on that page). The app additionally enforces the `hd=srisriuniversity.edu.in` hint and rejects other domains in `auth/callback`. |
| Azure (Entra ID) provider | Authentication → Providers → Azure | Optional, for faculty linked to Entra; tenant-restricted. |
| Email OTP | Authentication → Providers → Email | Enable "Email OTP" / magic link; set OTP length 6. |
| SMTP | Project Settings → Authentication → SMTP | Production sender (e.g. Resend/SES) so OTP & magic links go out; otherwise Supabase's rate-limited default is used. |
| MFA | Authentication → Multi-factor | Enable TOTP. The app enforces enrolment for staff roles. |
| CAPTCHA | Authentication → Attack protection | Optionally enable Turnstile/hCaptcha at the Auth level too; the app has its own CAPTCHA on every login form and the application form. |
| Point-in-time recovery | Database → Backups | Enable PITR (Pro plan) — referenced by the Backup & DR policy. |
| Storage | Storage | Buckets are created by migration `0005_storage.sql`; set a CDN/custom domain if desired. |

## 2. Vercel

1. Import the repo; set **Root Directory** to `apps/web`, framework Next.js, install command `pnpm install --frozen-lockfile` run from repo root (Vercel detects pnpm workspaces).
2. Environment variables: copy every key from `.env.example` with production values. Minimum: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN`, `NEXT_PUBLIC_CAPTCHA_PROVIDER` (+ keys), `CRON_SECRET`, `JOB_SECRET`, `APP_ENCRYPTION_KEY`, and any `ADAPTER_*` switched to real with their credentials.
3. Cron: `apps/web/vercel.json` schedules `/api/cron/<job>` endpoints (Vercel sends `Authorization: Bearer $CRON_SECRET`). Either Vercel cron **or** Supabase scheduled Edge Functions should be enabled, not both.
   - `vercel.json` is currently the **Hobby (free) schedule**: every job runs at most once a day, because Hobby rejects deployments with more frequent crons. Reminders run daily at 06:00 IST with `?daily=true` (one reminder for each class in the next 24 hours, no 15-minute reminder), and attendance syncs nightly at 00:00 IST.
   - **On Vercel Pro**, replace `vercel.json` with `vercel.pro.json` (reminders every 5 minutes, attendance hourly) and redeploy. Nothing else changes; reminders de-duplicate across both schedules.
3a. Integrations added in December 2026: `ADAPTER_MEETINGS=graph` with `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_SERVICE_ACCOUNT_UPN`, `MS_SERVICE_ACCOUNT_OBJECT_ID` (Teams); `GOOGLE_SERVICE_ACCOUNT_JSON` or `GOOGLE_DRIVE_API_KEY` (Drive video streaming). Transcription runs on GitHub Actions, not Vercel: add repository secrets `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and the Google credential.
4. Add the production domain (e.g. `online.srisriuniversity.edu.in`) and update Supabase Site URL / Redirect URLs.
5. Webhooks to register with vendors: `https://<domain>/api/webhooks/payments` (Razorpay), `/api/webhooks/proctoring`, `/api/webhooks/turnitin`.

## 3. Local development

```bash
pnpm install
cp .env.example .env     # fill in Supabase values (hosted or local)
pnpm db:migrate
pnpm db:seed
pnpm dev                 # http://localhost:3100
```

Local Supabase instead of the cloud project (needs Docker): `pnpm exec supabase start`, then set `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, the local anon/service keys printed by the CLI, and `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`. All adapters default to **mock**, so the entire lifecycle runs without external credentials.

## 4. Switching adapters to real services

Set `ADAPTER_<NAME>=<real>` plus that service's variables (see `.env.example` and `packages/adapters/README.md`). The Admin → Settings → Integrations page shows the current mode and whether each secret is set (masked).

### DigiLocker (Aadhaar eKYC + ABC ID)

1. Register the University as a **Requester** on the DigiLocker Partner Portal (NeGD / MeitY; APIs on API Setu). Ask for **eAadhaar** and **issued documents** (for the ABC / APAAR ID). The authorised signatory is the Registrar.
2. Test in the sandbox:
   - Register the callback `https://<domain>/api/apply/digilocker/callback`. It must be HTTPS and match exactly.
   - Set `ADAPTER_IDENTITY=digilocker`, `DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET`, `DIGILOCKER_REDIRECT_URI` and the sandbox `DIGILOCKER_BASE_URL`.
3. Confirm the eAadhaar (`/3/xml/eaadhaar`) and issued-documents (`/2/files/issued`) paths and the ABC card's doctype against NeGD's onboarding documents. If they differ, adjust `packages/adapters/src/identity/real.ts` (`parseEaadhaar` and `findAbcId`; both have unit tests in `apps/web/src/lib/digilocker.test.ts`).
4. Switch to production credentials, remove `DIGILOCKER_BASE_URL` and redeploy. The Aadhaar step now shows **Continue to DigiLocker** instead of the test-mode OTP.

Sign-in state (PKCE verifier and redirect URI) is kept in `identity_sessions`. That table is service-role only, rows expire after 15 minutes and are deleted on use, so the redirect and the callback may run on different Vercel instances.

## 5. Observability

- `GET /api/health` — DB reachability, latency, adapter modes (use for uptime monitors).
- `GET /api/status` + `/status` page — component status for students.
- Structured logs: all server actions write to `activity_logs`; set `SENTRY_DSN` to enable error tracking hook in `instrumentation.ts`.
- Load test: `pnpm load` (k6) — see `docs/LOAD_TEST.md`.

## 6. v2 release checklist

1. **Database:** `pnpm db:migrate` applies `0001`–`0033` (v2 adds 0009–0033: branding, OTP lockout, numbering sequences, learning, assessment, exam and results integrity, profile and staff privacy, notification preferences, missing templates). Then run:
   - `node scripts/rls-audit.mjs`: 0 errors expected
   - `node scripts/plpgsql-lint.mjs`: "no suspects"
2. **`DATABASE_URL`:** the direct host `db.<ref>.supabase.co` is IPv6-only. Use the session pooler `postgresql://postgres.<ref>:<pw>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres` for scripts and CI. The session pooler allows 15 clients; use port 6543 (transaction mode) for heavy batch jobs.
3. **Edge Functions:** after any change to `apps/web/src/lib/jobs`, run `node scripts/deploy-functions.mjs` (it re-syncs `_shared/jobs` first). v2 functions were redeployed on 6 Oct 2026.
4. **`NEXT_PUBLIC_APP_URL` must be the HTTPS domain.** The Content-Security-Policy adds `upgrade-insecure-requests` only for HTTPS URLs.
5. **Rotate before go-live:** the Supabase secret key, database password and personal access token used during development.
6. **Auth settings:** shorten the JWT expiry (Authentication → Sessions) if a device signed out by the session limit must lose access sooner than 1 hour. Raise the sign-in rate limits if many learners share one campus IP.
7. **Pre-release gates (all must pass):**
   - `pnpm exec playwright test -c tests/playwright.config.ts`: 98 tests, application → certificate
   - `node scripts/security-probe.mjs`: "no leaks"
   - `node tests/smoke/a11y-scan.mjs`: every page `ok` in light and dark
   - `k6` `PROFILE=load` on staging: thresholds green
8. **Service worker:** bump `CACHE` in `public/sw.js` whenever the public shell changes.
9. **Vendors:** switch `ADAPTER_*` to the real services (payment, proctoring, Turnitin, video, meetings, workspace, SMS with DLT-registered templates) and register the webhooks in §2.5.
