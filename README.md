# SSU Online — Sri Sri University Online & Distance Learning LMS

One web platform for the complete online-degree lifecycle at Sri Sri University: public application → verification → fee → enrolment → learning → live classes → assessment and proctored exams → results and promotion → QR-verifiable degree → alumni. Built to satisfy the UGC checklist for Non-SWAYAM Online Learning Platforms; see [docs/COMPLIANCE_MATRIX.md](docs/COMPLIANCE_MATRIX.md).

**Stack:** Next.js 16 (App Router, React 19, TypeScript, Tailwind 4) · Supabase (Postgres with row-level security, Auth, Storage, Edge Functions) · pnpm workspaces. Every third-party service sits behind an adapter with a working mock, so the whole lifecycle runs with no external credentials.

## Quick start

Requires Node 20+ and pnpm 10+. On machines with under 8 GB of RAM, prefer `pnpm build && pnpm start` over `pnpm dev` (see ASSUMPTIONS 906).

```bash
pnpm install
cp .env.example .env        # fill in the Supabase values (see below)
pnpm db:migrate             # apply supabase/migrations/*.sql
pnpm db:seed                # demo data + demo logins (≈30 s, idempotent)
pnpm dev                    # http://localhost:3100
```

`pnpm setup` runs install, migrate and seed in one go.

### Environment

All configuration lives in one root `.env`, loaded by the app, scripts and seed. `.env.example` lists every variable. Minimum to run:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser + server client (RLS-enforced) |
| `SUPABASE_SECRET_KEY` | Server-only admin client. Never prefix with `NEXT_PUBLIC_` |
| `DATABASE_URL` | Direct Postgres for migrations and seed (percent-encode the password) |
| `NEXT_PUBLIC_APP_URL` | Base URL for links in emails, QR codes and certificates |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | Only for deploying Edge Functions |
| `ADAPTER_*` | `mock` (default) or the real provider name per integration |

Local Supabase instead of the cloud project (needs Docker): `pnpm exec supabase start`, then point the URL, keys and `DATABASE_URL` at the local stack.

## Demo logins

Password for every seeded account: **`Ssu@2026!`** — sign in through the **Staff** tab (email + password). Seeded staff are pre-marked as MFA-enrolled so the demo skips TOTP; real staff accounts must enrol an authenticator on first login.

| Role | Email | Lands on |
|---|---|---|
| Super Admin | superadmin@srisriuniversity.edu.in | `/admin` |
| Admin (OL Cell) | admin.olcell@srisriuniversity.edu.in | `/admin` |
| Faculty | faculty.anjali@srisriuniversity.edu.in (also .rajesh, .priya, .sandeep, .kavita) | `/faculty` |
| Faculty + Mentor | faculty.debasish@srisriuniversity.edu.in | `/faculty` (switch workspace in the avatar menu) |
| Mentor | mentor.suresh@srisriuniversity.edu.in (also .lakshmi, .arun) | `/mentor` |
| Evaluator | evaluator.meera@srisriuniversity.edu.in (also .vikram) | `/evaluator` |
| Proctor | proctor.ravi@srisriuniversity.edu.in | `/proctor` |
| Student, MBA Jul-2026 | student05@srisriuniversity.edu.in | `/student` |
| Student, fast / slow learner | student07 / student10 | `/student` |
| Student, fee overdue | student08 | `/student/fees` |
| Student, inactive > 14 days | student11 | dropout-risk demo |
| Student, BACKLOG | student35 | results & promotion demo |
| Student, MCA | student36 | |
| Graduated / Alumni | student39 / student40 | `/student/certificates` |
| Applicants (APPLICANT → FEE_PAID) | student01 – student04 | `/applicant` |

All student emails are `studentNN@srisriuniversity.edu.in`. The seed prints a degree-certificate verification link and a one-time ERP API key at the end.

## Walking the full lifecycle (mock adapters)

1. **Apply** at `/apply` → choose MBA → complete the wizard. Email and mobile OTPs print in the dev-server console; the mock Aadhaar OTP is `123456`; tick the mock CAPTCHA.
2. **Verify & shortlist** as admin in `/admin/admissions` (accept documents → Verify → Shortlist; an invoice is created).
3. **Pay** from the public tracker `/apply/status` (or `/applicant`) → mock checkout → *Pay*. Enrolment ID, mentor and batch group are assigned automatically; receipt and ID card PDFs download.
4. **Learn** as a student: `/student/subjects` → chapter player (backup-host fallback, in-video quiz, faculty chat) → chapter quiz unlocks the next chapter.
5. **Assess**: assignments with Turnitin similarity, `/student/exams` registration → hall ticket → `/exam/<id>/checks` identity + face match → exam room with timer, autosave, scratchpad and proctoring flags.
6. **Evaluate** in `/evaluator/scripts` (anonymised), moderate in `/faculty/evaluation`, watch live attempts in `/proctor`.
7. **Results** in `/admin/results` → compute → publish → run promotion.
8. **Degree** in `/admin/results/degrees` → check eligibility → issue provisional/degree certificate → verify publicly at `/verify/<token>`.

## Project layout

```
apps/web                 Next.js app for every role (src/app/<role>/…, src/lib, src/components)
packages/adapters        payment, sms, email, video (+backup), proctoring, turnitin, identity, meetings, workspace, erp, scorm — real + mock
packages/pdf             receipt, hall ticket, marksheet, certificate, ID card (pdf-lib + QR)
supabase/migrations      schema, RLS, business functions, storage buckets
supabase/functions       Edge Functions: jobs (meetings, reminders, attendance, dropout risk, retention, results) and webhooks
seed/                    demo data (3 programmes, 2 batches each, 40 students across all lifecycle stages, a completed exam cycle)
scripts/                 migrate, sql, deploy-functions, compliance-matrix, rls-audit, create-api-key
tests/                   Playwright e2e (tests/e2e) and the role-by-role smoke crawler (tests/smoke)
load/                    k6 load-test script
docs/                    ASSUMPTIONS, COMPLIANCE_MATRIX, ARCHITECTURE, API + openapi.yaml, DEPLOYMENT, LOAD_TEST, policies/, USER_GUIDES/
```

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Run, build or serve the web app on port 3100 |
| `pnpm db:migrate` | Apply pending SQL migrations (tracked in `public._migrations`) |
| `pnpm db:seed` | Load demo data (safe to re-run) |
| `pnpm functions:deploy` | Deploy Edge Functions and set their secrets |
| `pnpm test` | Unit tests (vitest) |
| `pnpm test:e2e` | Playwright tests (starts the dev server if needed) |
| `pnpm smoke` | Sign in as every role and load every page against seeded data |
| `pnpm test:flows` | Drive the payment webhook, PDFs, REST API and hosted Edge Functions, then re-seed |
| `pnpm rls:audit` | Query every table as every role; fails on any policy error |
| `pnpm compliance:matrix` | Regenerate `docs/COMPLIANCE_MATRIX.md` from the live matrix data |
| `pnpm load` | k6 load test (`docs/LOAD_TEST.md`); `PROFILE=local` for a single machine |
| `node scripts/brand-assets.mjs` | Rebuild `public/brand` (building, campus, founder, icons, PDF assets) from `brand-assets/` |
| `node scripts/security-probe.mjs` | Negative tests through the real API for anon, learner, faculty, mentor and evaluator; exit 1 on any leak |
| `node scripts/plpgsql-lint.mjs` | Flags PL/pgSQL variables that shadow columns (the bug class behind two v2 fixes) |
| `node scripts/compliance-evidence.mjs` | Attach v2 test evidence to the compliance matrix (then `pnpm compliance:matrix`) |
| `node scripts/sql.mjs "<sql>"` | Run one SQL statement against `DATABASE_URL` (operators) |
| `node tests/smoke/a11y-scan.mjs` | axe WCAG 2.1 AA scan of 18 pages in light and dark themes |
| `node tests/smoke/perf.mjs` | Server response time per key page and role |
| `powershell -File scripts/serve-prod.ps1` | Build and serve production on :3100 (used for the e2e suite on low-memory machines) |

## v2 review (October 2026)

The platform went through a 21-stage review (brand, every learner/staff journey, security, accessibility, performance). Every stage, its findings, changes, tests and verdict are in [docs/REVIEW_LOG.md](docs/REVIEW_LOG.md); the inspection walkthrough is [docs/UGC_DEMO_SCRIPT.md](docs/UGC_DEMO_SCRIPT.md); the compliance matrix now names the automated test proving each item ([docs/COMPLIANCE_MATRIX.md](docs/COMPLIANCE_MATRIX.md)).

**Brand assets.** The SSU iconic building (`public/brand/ssu-iconic-building*`) is the only building image, used everywhere: heroes, emails, PDFs, social card and PWA. The campus photo is used on About, Contact, Help and Verify, and the founder portrait on the landing and `/about/founder`. The tagline *Best of East and West* and the founder text live in **Admin → Settings → Branding & content**; nothing is hard-coded. The draft founder text is `docs/content/founder.md` and needs university approval.

**Highlights.**
- Grades, exam attempts, progress and certificates can no longer be forged over the API (database guards).
- Personal data is need-to-know, evaluation is blind in the API, and a CSP is in place.
- All times are IST.
- Accessibility meets WCAG 2.1 AA (light and dark).
- Charts carry data tables.
- Dropout-risk scoring works.
- The quiz player, MCQ grading and faculty grading were fixed.
- Admin limits (session timeout, max sessions, download default, social share) now take effect.

**Tests.** 98 Playwright end-to-end tests (application → certificate, plus each stage's happy path and two failure paths) and 36 unit tests.

## Deployment

Vercel (root directory `apps/web`) in front of Supabase Cloud in ap-south-1. Step-by-step, including the dashboard settings that cannot be scripted (Google OAuth provider, SMTP, MFA, PITR), is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Webhook and REST integration endpoints are documented in [docs/API.md](docs/API.md) and [docs/openapi.yaml](docs/openapi.yaml).

## Before production

- Rotate the Supabase secret key, database password and access token used during the build.
- Enable the Google provider restricted to `srisriuniversity.edu.in`, configure SMTP, and switch CAPTCHA to Turnstile or hCaptcha.
- Set `ADAPTER_*` to real providers and supply their credentials (Razorpay, MSG91, Resend, Bunny Stream, YouTube, Mettl, Turnitin, DigiLocker, Microsoft Graph, Google Workspace).
- Run `pnpm load` (`PROFILE=load`) on the bom1 staging deployment and paste the results into the load-test report policy document. The laptop baseline is in `docs/LOAD_TEST.md`.
- Follow the v2 release checklist in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#6-v2-release-checklist).
- Replace placeholder helpdesk phone numbers in Admin → Settings and the support policy.

Everything stubbed, defaulted or assumed is listed in [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md).
