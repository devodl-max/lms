# Assumptions & defaults

Numbered, living log. Each entry: what was assumed, why, where it lives, how to change it.

## Platform foundation (core)

1. **Next.js 16 "proxy" instead of middleware.** Session refresh + optimistic role redirects live in `apps/web/src/proxy.ts` → `src/lib/supabase/proxy.ts`. Why: Next 16 renamed middleware to proxy. Change: edit the matcher in `proxy.ts`.
2. **Single root `.env`** is loaded by `apps/web/next.config.ts` (dotenv) and by all scripts/seeds, so one file configures everything. Change: create `apps/web/.env.local` to override per app.
3. **Hosted Supabase project is the default target** (ref `tqfgtiliwbmmfuqwpzgy`, region ap-south-1). Local Supabase (`supabase start`) works with the same migrations by pointing `DATABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL` at it; Docker is required for local only. Why: no Docker on the build machine.
4. **Roles are an array on `profiles.roles`** (enum `user_role`), supporting multi-role users; `super_admin` passes every `requireRole` check. RLS helper functions live in schema `lms` and are `security definer`. Change: `supabase/migrations/0001_types_and_helpers.sql`.
5. **Lifecycle split:** `applications.status` covers DRAFT→APPLICANT→VERIFIED→SHORTLISTED→FEE_PAID→ENROLLED (+REJECTED/WITHDRAWN); `enrolments.status` covers ENROLLED→ACTIVE→EXAM_REGISTERED→RESULT_DECLARED→PROMOTED|BACKLOG→DEGREE_ELIGIBLE→GRADUATED→ALUMNI (+SUSPENDED/WITHDRAWN). Every change is written to `status_transitions` by `transition_application` / `transition_enrolment`. Change: `0004_functions.sql`.
6. **Student Google sign-in is domain-restricted** to `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN` (default `srisriuniversity.edu.in`) in `src/app/auth/callback/route.ts`; non-domain Google logins are signed out unless the profile already has a staff role. The Google provider must be enabled in the Supabase dashboard (see docs/DEPLOYMENT.md); until then seeded students can use the Staff tab with email+password for demos.
7. **Staff MFA is mandatory**: `/me` redirects staff without a verified TOTP factor to `/me/security?enrol=1`. Seeded demo staff have `mfa_enrolled=true` to skip the gate; a real account enrols on first login. Change: `src/app/me/page.tsx`.
8. **CAPTCHA provider defaults to `mock`** (`NEXT_PUBLIC_CAPTCHA_PROVIDER`), a checkbox that issues a token; set `turnstile` or `hcaptcha` plus site/secret keys for production. Code: `src/components/captcha.tsx`, `verifyCaptcha` in `src/lib/auth.ts`.
9. **Applicant sign-in uses Supabase email OTP** (magic code) rather than passwords; staff use password + TOTP. The mock email adapter prints OTPs to the server console.
10. **Content naming convention** `U<unit>-<Topic>-<seq>` is validated by `validContentName` (`src/lib/utils.ts`) regex `^U\d{1,2}-[^-]{2,80}-\d{2}$`.
11. **Grading / internal marks defaults** live on `programs`: grading scheme O/A+/A/B+/B/C/F, pass 40%, internal weightage quiz 30 / assignment 40 / forum 10 / attendance 20 with a 30:70 internal:external split. `compute_internal_marks` and `process_results` implement them. Change per program in Admin → Programs.
12. **Promotion rule default**: max 2 backlogs and no fee dues → PROMOTED, else BACKLOG (`run_promotion`). Degree rules: all semesters passed, project passed (if a project subject exists), no dues, minimum duration.
13. **Mentor cap** is `platform_settings.mentor_cap` (250); `assign_mentor` picks the least-loaded active mentor under the cap and returns null when all are full.
14. **Session generation** (`generate_sessions`) interprets the weekly grid in Asia/Kolkata and skips `academic_calendar` holidays for the batch, the program, or global.
15. **Retention**: `data_retention` seeds proctoring/exam data at 5 years; `purge_expired_data` never deletes before `retention_until` or when `legal_hold` is set.
16. **Storage buckets** are created by migration `0005_storage.sql`; private buckets are served through signed URLs generated server-side. Avatars and public assets are public.
17. **[Superseded by 1004–1005]** **Brand assets** are the official SSU logo and campus photographs downloaded from srisriuniversity.edu.in (`apps/web/public/brand/*`), resized with sharp. Replace files in that folder to re-brand; colours are CSS tokens in `src/app/globals.css`.
18. **PWA**: manifest + a hand-written service worker (`public/sw.js`) registered by the app shell; app-shell caching only, no offline exam taking.
19. **Low-bandwidth mode** is a per-profile flag (`profiles.low_bandwidth`) toggled in the sidebar; it sets `html[data-lowbw="1"]` which hides decorative imagery and defaults video to audio-only.
20. **Activity logging** goes through `log_activity` RPC (user context) or the admin client (system); it is best-effort and never throws into user flows.
21. **Dev server port is 3100** (3000 was occupied on the build machine); `NEXT_PUBLIC_APP_URL` and Playwright's base URL follow it. Change: `apps/web/package.json` scripts and `.env`.

## Policies & documentation (docs/policies, docs/USER_GUIDES, docs/ARCHITECTURE.md)

22. **Uptime SLA target 99.5% monthly (99.9% during exam windows)**, maintenance window Sunday 02:00–05:00 IST. Where: `docs/policies/uptime-sla.md`.
23. **Retention periods beyond the DB defaults** (invoices 8 years, results/certificates permanent, applications 2 years) are policy statements in `data-retention-policy.md`; the `data_retention` table holds the enforced subset.
24. **Backup/DR objectives** RPO ≤ 5 min (Supabase PITR) and RTO ≤ 4 h; weekly backup verification and a video-host health check are documented jobs, implemented as the `jobs-*` Edge Functions / `/api/cron` routes where present, otherwise manual runbook steps.
25. **Concurrent users** are defined as sessions active in a 5-minute window: 5,000 design capacity, 2,000 load-tested (template report until `pnpm load` results are pasted in).
26. **Cost-optimisation** targets (per-student monthly infra cost, CDN offload, cold storage of recordings after 12 months) are in `cost-optimisation-strategy.md`.
27. **CDOE / OL Cell roles and staffing norms** (Director, Programme Coordinators, Course Mentors 1:250, Tech Support tiers 0–3) are assumed in `ol-cell-organisation-chart.md` and `technical-support-structure.md`; phone numbers are placeholders and functional mailboxes (`dpo@`, `odl-support@`, `cdoe@`, `it-services@srisriuniversity.edu.in`) are assumed.
28. **Governance bodies** (Academic Council, CDOE Board of Studies, Examination Board, Course Review Committee) and their approvals mapping to platform records are assumed in `academic-governance.md`.
29. **All policy documents are v1.0, effective 1 Oct 2026, approver "Director, CDOE"**; they are seeded into `compliance_documents` and editable in Admin → Compliance → Documents.
30. **Refund schedule** (100% before batch start minus processing fee, 50% within 15 days, nil after) is a policy default in `sops.md` SOP-06; the refund workflow in the app does not enforce the percentages automatically.
31. **Support SLAs** P1 4 h / P2 8 h / P3 2 business days / P4 5 business days are documented, not enforced by the ticket module.
32. **Faculty training gate** ("only certified faculty assigned to online subjects") is a policy statement; the app records training policy and MOOC workshop records but does not block assignment.
33. **User guides and the in-app Help page share content**: `docs/USER_GUIDES/*.md` are seeded into `help_articles` by the seed script; edit either and re-seed, or edit the article in the database.

## @ssu/adapters

34. **All adapters default to `mock`.** Any unset or unknown `ADAPTER_*` value falls back to the mock with a console warning so the app never crashes on a typo. Where: `packages/adapters/src/env.ts` (`adapterName`). Change: set the env var to a real implementation name listed in `packages/adapters/README.md`.
35. **Adapter singletons are cached per process.** `adapters.<name>` resolves once and is reused; flipping `ADAPTER_*` at runtime needs `resetAdapters()`. Where: `packages/adapters/src/registry.ts`.
36. **Mock log is an in-memory ring buffer of 200 entries**, per Node process (so per Next.js worker; not shared across serverless instances). Where: `packages/adapters/src/mock-log.ts`. Mocks also print to the console unless `ADAPTER_MOCK_QUIET=1`.
37. **Mock payment ids** are `order_mock_<unix-ms>`, `pay_mock_<unix-ms>`, `rfnd_mock_<unix-ms>`; the mock checkout page lives at `/student/fees/mock-checkout?order=<id>`. Mock webhooks are HMAC-SHA256 over the raw body with secret `mock` (same header shape as Razorpay: `payload.payment.entity`). `buildMockWebhookBody()` produces a signed body for the checkout page to POST. Where: `packages/adapters/src/payment/mock.ts`.
38. **Amounts are major units (rupees) at the adapter boundary**; the Razorpay adapter converts to paise. `checkout.amount` is in paise because that is what the hosted checkout expects. Where: `payment/types.ts`, `payment/real.ts`.
39. **Razorpay capture** fetches the payment to learn the amount when the caller does not pass one, and treats an already-captured payment as success. Where: `payment/real.ts`.
40. **MSG91**: 10-digit mobiles are prefixed with `91`; `text` is passed as a flow variable named `text` when no explicit var exists. Default sender id `SSUODL`. Where: `sms/real.ts`.
41. **Mock email OTP detection** uses a regex (`otp|code|passcode|password` followed by 4-8 digits or an 8-20 char token) so testers can read the OTP from the console block / mock log. Where: `email/mock.ts` (`extractOtp`).
42. **Mock video returns public sample media**: HLS `https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8`, MP4 `https://www.w3schools.com/html/mov_bbb.mp4`, audio-only `https://www.w3schools.com/html/horse.mp3`, thumbnail from `image.mux.com`. Upload targets point at `<NEXT_PUBLIC_APP_URL>/api/mock/video-upload/<id>` (the app may implement that route as a no-op sink). Where: `video/mock.ts`.
43. **Mock video backup behaves like YouTube**: any 11-char id is embedded as `https://www.youtube.com/embed/<id>`, anything else falls back to Big Buck Bunny (`aqz-KE-bpKQ`). Where: `video/mock.ts`.
44. **Audio-only playback** is only truly supported by the mock. Bunny falls back to the 240p MP4 rendition, Cloudflare to the HLS manifest with a low `clientBandwidthHint`. Where: `video/real.ts`.
45. **YouTube backup upload needs an OAuth access token** (`YOUTUBE_OAUTH_TOKEN`); the `YOUTUBE_API_KEY` from `.env.example` cannot upload. `pushFromUrl` throws for YouTube (no server-side fetch API). Where: `video/real.ts`.
46. **Mock proctoring sessions are in memory** (Map keyed by `proc_mock_<sha256(examAttemptId)[:16]>`, so re-entering an exam reuses the session). Identity check score = `0.62 + fnv1a(photo)%38/100`, pass at >= 0.70 with liveness = photo longer than 100 chars. `simulateFlags` draws from a weighted mix (gaze_away 35%, tab_switch 25%, no_face 15%, audio 12%, multiple_faces 8%, phone 5%). Risk score = low*3 + medium*8 + high*20, capped at 100; `review` at 25, `terminate` at 60. Where: `proctoring/mock.ts`.
47. **Mettl API shape is assumed** (`/proctoring/sessions...` with HMAC-signed form params) because the real contract-specific docs are not available; paths are configurable via `METTL_API_BASE`. Where: `proctoring/real.ts`.
48. **Mock Turnitin score** = `5 + fnv1a(submissionId) % 41` (5..45, deterministic). Report URL `/faculty/turnitin/mock/<turnitinId>`; status is `pending` for the first 3 s after submit so the UI shows a processing state once. Where: `turnitin/mock.ts`.
49. **Real Turnitin** uses the Core API (TCA) with the search repositories `INTERNET, SUBMITTED_WORK, PUBLICATION, CROSSREF`; the viewer URL is minted for an `INSTRUCTOR` permission set. Where: `turnitin/real.ts`.
50. **Mock Aadhaar/KYC OTP is `123456`**, valid for 10 minutes, max 5 attempts. The verification token is `idv_<sha256(APP_ENCRYPTION_KEY | ref | applicationId | name)>`; no Aadhaar number is ever requested, returned or stored (matches `profiles.aadhaar_ref` comment). Where: `identity/mock.ts`.
51. **DigiLocker is implemented as OAuth2 + PKCE**: `startVerification` returns `redirectUrl`; the callback should call `confirmOtp({ verificationRef: state, otp: code })`. Name match is a normalised case-insensitive compare. Where: `identity/real.ts`.
52. **Mock Teams meeting** join url `https://teams.microsoft.com/l/meetup-join/mock/<id>`; attendance is synthesised from the optional `participants` list (else 5 default SSU students) with ~15% absent, 0-10 min late, 55-100% stay; recording url is a OneDrive/SharePoint-looking link. Meetings created before a restart are reconstructed as shells so lookups never fail. Where: `meetings/mock.ts`.
53. **Graph breakout rooms** are emulated by creating one extra online meeting per room (Graph has no public breakout-room API). Meetings record automatically by default. Where: `meetings/real.ts`.
54. **Workspace email** = `<enrolment-id slugified>@<NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN | srisriuniversity.edu.in>` (e.g. `SSU/ODL/2025/0042` -> `ssu-odl-2025-0042@...`); temp password is 12 chars with upper/lower/digit/symbol. Google users go to org unit `/Students/ODL` and must change password at next login; an existing account is reused with a password reset (`created: false`). Where: `workspace/mock.ts`, `workspace/real.ts`.
55. **ERP `http` adapter** assumes a generic JSON bridge: `POST /students`, `GET /fees?since=`, `POST /results` with an `x-api-key` header. Mock `importFees()` echoes a 15,000 "Semester fee" row for up to the last 10 exported students. Where: `erp/`.
56. **SCORM manifest parsing is regex-based** (no DOM in Node): picks the first organization title, the first `item` with an `identifierref`, and that resource's `href` (falling back to the first `sco` resource, then `index.html`). xAPI statements use ADL verb IRIs; `sendXapi` stores to an in-memory list (last 500) instead of an LRS. Where: `scorm/mock.ts`.
57. **`notify.sendMulti` push channel is a no-op** returning `{status:'queued'}`; web push is sent by the app using `push_subscriptions`. Where: `notify.ts`.
58. **Relative imports inside the packages are extensionless** (`./mock`, not `./mock.js`) because they are consumed by the Next.js bundler (`moduleResolution: Bundler`), not by Node directly.

## @ssu/pdf

59. **Standard fonts only (Helvetica/Times)**, so text is sanitised to WinAnsi: the rupee sign renders as `Rs.`, dashes/quotes are normalised, other non-Latin characters become `?`. Where: `packages/pdf/src/layout.ts` (`safe`). Change: embed a TTF with `@pdf-lib/fontkit` and remove `safe`.
60. **Logo is optional**: pass `logoPng` bytes. `public/brand/ssu-logo.png` is transparent but ~600 KB (embedded as-is in every document); `ssu-logo-240.png` is small but has an opaque dark background that shows on the maroon band, so the app should resize the transparent logo once (sharp) and cache it. Without `logoPng` a gold/maroon "SSU" circle placeholder is drawn. Where: `layout.ts` (`drawHeader`, `drawLogoPlaceholder`).
61. **Photos (`photoUrl`) are fetched with a 5 s timeout** and must be PNG or JPEG; any failure draws a silhouette placeholder rather than throwing. Where: `layout.ts` (`tryEmbedPhoto`, `drawPhotoBox`).
62. **QR codes** are generated with `qrcode` (error correction M, maroon on white) and encode `verifyUrl` where one exists; receipts encode `SSU-RECEIPT|<receiptNo>|<paymentId>|<total>`, hall tickets without a URL encode `SSU-HALLTICKET|<no>|<enrolmentId>`, ID cards `SSU-ID|<enrolmentId>|<validTill>`. Where: each document file.
63. **Division labels** on certificates derive from CGPA (>= 8.5 Distinction, >= 6.5 First, >= 5.5 Second, else Pass) unless `division` is passed. Where: `certificate.ts` (`divisionFor`).
64. **Grading scale text** on the marksheet is the 10-point UGC scale (O=10 ... P=4, F/AB=0); rows graded `F` or `AB` are printed in red and excluded from "credits earned". Where: `marksheet.ts`.
65. **ID card** is CR80 (85.6 x 54 mm) rendered at 2x (485 x 306 pt) with a front and a back page; helpline number is a placeholder `1800-XXX-XXXX` and the campus address is the public Cuttack address. Where: `id-card.ts`.
66. **Dates are formatted in Asia/Kolkata** (`dd MMM yyyy[, hh:mm am/pm]`) and amounts with Indian digit grouping. Where: `layout.ts` (`fmtDate`, `inr`).

## Integration & jobs

200. **Jobs are written once, run twice.** The canonical job/webhook logic lives in `apps/web/src/lib/jobs/*.ts` (runtime-neutral: no `process`, `Buffer` or `node:*`), and `scripts/deploy-functions.mjs` copies it to `supabase/functions/_shared/jobs/` (adding Deno `.ts` import suffixes) before every deploy. Edge Functions and `/api/cron/[job]` therefore execute identical code. Why: one place to fix bugs; the app also works on Vercel alone. Change: edit the source in `apps/web`, never the generated copy.
201. **JOB_SECRET / CRON_SECRET** are generated (48 hex) into root `.env` by the deploy script when missing. Edge job functions require `x-job-secret` (or `Authorization: Bearer <JOB_SECRET|service-role key>`); `/api/cron/<job>` accepts `Authorization: Bearer <CRON_SECRET>` (what Vercel sends) or `x-job-secret`. Rotate with `supabase secrets set JOB_SECRET=...` + Vercel env.
202. **Gateway JWT on job functions, none on webhooks.** `jobs-*` and `notify-dispatch` are deployed with JWT verification (the Supabase gateway accepts the project's `sb_publishable_`/`sb_secret_` keys as Bearer), webhooks with `--no-verify-jwt` because vendors cannot send a Supabase JWT; they verify an HMAC signature instead. Set `JOBS_VERIFY_JWT=false` or `--jobs-no-verify-jwt` to drop the gateway check.
203. **Webhook signature default = `mock`.** `payments-webhook` (`x-razorpay-signature`), `proctoring-webhook` (`x-proctoring-signature`) and `turnitin-webhook` (`x-turnitin-signature`) verify `HMAC-SHA256(raw body, secret)` hex with `RAZORPAY_WEBHOOK_SECRET` / `PROCTORING_WEBHOOK_SECRET` / `TURNITIN_WEBHOOK_SECRET`, each defaulting to `"mock"` so the mock checkout page and vendor sandboxes work without configuration. Production: set real secrets in `.env` and `supabase secrets set`. The Next.js payments route prefers `adapters.payment.verifyWebhook` when `@ssu/adapters` exports it.
204. **Cron schedules (IST -> UTC)**: create-meetings daily 02:00 (`30 20 * * *`), reminders every 5 min (`*/5 * * * *`), attendance hourly (`0 * * * *`), dropout-risk Monday 03:00 (`30 21 * * 0`), retention purge daily 04:00 (`30 22 * * *`). Defined in `apps/web/vercel.json` (Vercel cron) and documented for pg_cron in `supabase/functions/README.md`. Nothing is scheduled automatically on the Supabase side - run the pg_cron SQL once.
205. **Reminder windows and de-duplication.** Class reminders fire for sessions starting in (now+23h, now+24h] and (now, now+15m]; assignment/exam reminders for due dates in (now, now+24h]. Duplicates are prevented by `notifications.payload` containing `{session_id|assignment_id|exam_id, window}` per user, so the 5-minute cadence never double-sends. Students who already submitted an assignment are not reminded.
206. **Mock attendance** (`jobs-sync-attendance`): a session is "ended" when `ends_at < now - 5min` and not cancelled; it is marked `completed`, 70-95% of the batch's active students get deterministic (seeded by session+student) present rows, the rest get `present=false` rows, and `recording_url` defaults to `https://mock-recordings.ssu-online.local/sessions/<id>.mp4` when the provider has none. Real Graph reports are used when `ADAPTER_MEETINGS=graph` (Next) or `MS_*` secrets exist (Edge).
207. **Teams meetings** use Graph client-credentials (`MS_TENANT_ID/MS_CLIENT_ID/MS_CLIENT_SECRET`, meetings created on `MS_SERVICE_ACCOUNT_UPN`, faculty added as `coorganizer`) when configured, otherwise `https://teams.microsoft.com/l/meetup-join/mock/<session_id>` with `teams_meeting_id = mock-<session_id>`. Window: sessions starting from 2h ago up to 7 days ahead.
208. **Dropout-risk snapshot** is stored in `platform_settings.risk_snapshot` as `{computed_at, counts, students: {<student_id>: {score, level, reasons, enrolment_id, name}}}`; mentors get a `dropout_risk` notification (no template row exists, so the built-in fallback text is used; add a `notification_templates` row with key `dropout_risk` to customise) at most once per student per 7 days.
209. **Receipt numbers** are `SSU/RCPT/<year>/<last 8 hex of payment uuid>` generated at capture (`applyPaymentEvent`); the receipt PDF (`receipt_pdf_ref`) is generated lazily by the fees UI with `@ssu/pdf`. A second webhook for an already-captured payment returns `{duplicate: true}` and changes nothing.
210. **Application fee -> enrolment** happens inside the payment webhook: when the paid invoice has `application_id` and the application is SHORTLISTED, it is moved to FEE_PAID and `enrol_from_application` runs (enrolment id, mentor, batch group, `welcome` notification). Failures are logged as `enrolment.failed` activity rows rather than failing the webhook (the gateway would otherwise retry a captured payment).
211. **API keys** for `/api/v1/*`: `Authorization: Bearer ssu_<48 hex>`; the table stores `prefix` (first 12 chars, lookup) and `key_hash` (sha256 hex). Scopes: `erp:read`, `erp:write`, `exam:read`, `exam:write`, `proctoring:webhook`, `turnitin:webhook`, `payment:webhook`, `admin:*` (wildcards `<resource>:*` accepted). Issue with `node scripts/create-api-key.mjs --name "ERP" --scopes erp:read,erp:write`; `last_used_at` is stamped on every call. `GET /api/v1/certificates/verify/{token}` is public.
212. **ERP student import** (`POST /api/v1/students/import`) creates an auth user with a confirmed email (no password - the student signs in with Google/OTP), a SHORTLISTED application with `applicant.source = "erp_import"`, then FEE_PAID + enrolment unless `fee_paid:false`. Re-imports of the same student/program/batch return `status: "exists"`.
213. **External marks** (`POST /api/v1/results`) are written as a `moderated` evaluation when the student has an exam attempt for that subject in the batch-semester (so `process_results` uses them), otherwise directly into `results.external_marks` with internal marks from `compute_internal_marks` and grade via `grade_for`. Running `process_results` later overwrites rows for students who do have attempts.
214. **Edge-side email/SMS** is mock by default (recorded as `activity_logs.action = 'notify.sent'` with `meta.mode = 'mock'`); setting `RESEND_API_KEY` / `MSG91_AUTH_KEY` as function secrets makes `_shared/notify.ts` call the providers directly. The Next.js side always goes through `@ssu/adapters` (`notifyUser` in `src/lib/notify.ts`).
215. **`/api/status`** probes web, db (`platform_settings`), storage (`listBuckets`), auth (`/auth/v1/health`), adapters (package loadable) and Edge Functions (OPTIONS on `notify-dispatch`); >2.5s latency = degraded, error = down, overall 503 only when something is down. Uptime is process uptime of the serverless instance, not historical availability.

## Public application, info pages & mentor

300. **Application wizard state** is a `DRAFT` row in `applications`, keyed by `tracking_id` stored in an httpOnly cookie, so applicants can close the browser and resume at `/apply/resume` (tracking id + email OTP). Where: `src/lib/apply.ts`, `src/app/apply/[programCode]/actions.ts`.
301. **Email and mobile OTPs** are 6-digit codes in `otp_codes`, valid 10 minutes, sent through the email/SMS adapters; the mock adapters print them to the server console. Where: `src/lib/otp.ts`.
302. **Consent text version is 1.0**, read from the `student-consent-text` compliance document (built-in copy if the database is empty); the accepted version and timestamp are stored on the application (`privacy_version`, `consent_accepted_at`).
303. **[Implementation superseded by 1011]** **Eligibility check is a soft warning**: percentages are compared with `programs.eligibility_criteria` and the result stored in `applications.eligibility_check`; it never blocks submission, verifiers decide.
304. **[Superseded by 1010]** **Public status tracker requires verification**: `/apply/status/<trackingId>` redirects to `/apply/status?error=verify` unless the visitor has proven the applicant's email or mobile in this browser, so a tracking id alone does not reveal personal data.
305. **Mock checkout** (`/pay/<orderId>` for applicants, `/student/fees/mock-checkout` for students) completes payments through the same pipeline as the Razorpay webhook (`src/lib/fees-lite.ts`): payment captured, invoice paid, receipt number issued, and for admission invoices `FEE_PAID` then `enrol_from_application`.
306. **Mentor sessions** are recorded as `academic_calendar` events (`event_type = 'mentor_session'`) with a mock Teams link, because `sessions` rows require a batch-semester timetable.
307. **Policy documents are served only from the database** (`compliance_documents`, seeded from `docs/policies/*.md`). There is no filesystem fallback, because reading paths above the app root made the bundler trace the whole monorepo and `docs/` is not deployed.

## Student workspace

400. **Read-only alumni mode**: students in GRADUATED, ALUMNI, SUSPENDED or WITHDRAWN status keep read access to content and downloads, but submit buttons are hidden. Where: `READ_ONLY_STATUSES` in `src/app/student/_lib/data.ts`.
401. **Video progress** is saved to `content_progress` every 15 seconds while playing; an item counts as completed at 90% watched. HLS uses native browser support or hls.js loaded from jsDelivr at runtime (no npm dependency). On a playback error the player switches to `backup_url` automatically (YouTube URLs render as an embed).
402. **In-video quiz checkpoints** pause the video at `video_timestamp` and must be answered before playback resumes; they do not count toward chapter unlocking (only end-of-chapter quizzes do, per `chapter_unlocked`).
403. **Quiz question selection** uses `selection_rules` (count and difficulty mix) from the subject or chapter bank, falling back to `question_ids`; long-answer questions are not auto-graded in quizzes and model answers are never shown to students.
404. **Peer review** shows two anonymised submissions from the same batch, chosen with the service role; reviewer and author names are never displayed.
405. **Badges** are awarded automatically: `first_login`, `first_quiz`, `quiz_master` (5 passed quizzes) and `7_day_streak`; the streak is distinct active days in the last 7 days from `activity_logs`.
406. **Feedback forms** require ratings on at least three of five areas. One end-of-subject form per subject and one end-of-semester form per semester are expected; this is guided in the UI, not enforced as a database constraint.
407. **Join button** appears 15 minutes before a session starts (`platform_settings.join_button_lead_minutes`) and stays until it ends; afterwards "Watch recording" shows when `recording_url` is set.
408. **Announcements page** (`/student/announcements`) lists every announcement the student can see; row-level security decides visibility by global, programme, batch or subject scope.

## Exam engine, evaluator & proctor

500. **Exam window**: the room opens 15 minutes before `starts_at`; an attempt ends at the earlier of `started_at + duration` and `ends_at + grace_minutes`. Re-entry after submission is blocked. Where: `src/lib/exam/time.ts`.
501. **Autosave every 15 seconds** and on change; answers and the scratchpad (strokes and notes) are also kept in `localStorage` while offline and flushed on reconnect.
502. **Biometric check (mock)** passes when the face-match score is at least 0.70 and liveness passes; the photo and ID image are stored in the private `exam-media` bucket. The real vendor's threshold applies when `ADAPTER_PROCTORING` is set.
503. **Simulated AI monitoring**: in mock mode the room asks the adapter for simulated flags every 60 seconds (gaze-away for the eye-tracking demo, multiple faces, audio); real tab switches and window blur are always recorded.
504. **Proctor console** polls live attempts every 10 seconds; candidates poll for termination every 15 seconds.
505. **Evaluator assignment**: a submitted attempt with subjective questions gets an `evaluations` row for the least-loaded active evaluator. Scripts are anonymised as the first 8 characters of the attempt id, and an evaluator can open only scripts assigned to them.
506. **Paper sets**: when an exam lists several `paper_ids`, each candidate gets one at random on start, stored on the attempt.

## Faculty workspace

600. **Faculty scope** is `subject_faculty`: faculty manage only subjects assigned to them, enforced by row-level security and by `assertSubject` in every action. Where: `src/lib/faculty/guard.ts`.
601. **Content edits create versions**: every change writes `content_versions`; rollback restores a version as a new version, so history is never rewritten.
602. **Engagement score** = content completion 30% + quiz average 30% + attendance 30% + forum activity 10% (5 posts = full forum score). Learner speed uses `learner_velocity` (fast at or above 125% of the batch median, slow at or below 60%). Dropout risk is computed live for up to 100 students per page view.
603. **Inactive learners** are those without a login for `platform_settings.inactive_days_threshold` days (default 7).
604. **Late penalty** on assignments comes from `resubmission_rule.late_penalty_percent` within `late_days`; submissions after the late window are blocked.
605. **Mock Turnitin report pages** accept either a submission id or the report id stored in `similarity_report_url`.

## Admin workspace

700. **Shortlisting creates the first-instalment invoice** from the programme `fee_structure` with its `due_days`; admins can mark offline payments as paid, which runs the same enrolment pipeline.
701. **Bulk import** validates name, email, mobile, programme code, batch label and date of birth, creates confirmed auth users without passwords (students sign in with Google or email OTP) and offers failed rows as a CSV built in the browser.
702. **Batches** auto-create six-month semester blocks and a batch group when no end date is given.
703. **Timetable generation** respects holidays in `academic_calendar`; bulk reschedule shifts selected sessions by days or minutes.
704. **Entra ID link** for faculty is stored in `profiles.address.entra_upn` until a dedicated column is needed; impersonation is deliberately not offered.
705. **Reports** export up to 10,000 rows per run as CSV, XLSX or a simple table PDF.
706. **Retention rules** for proctoring sessions, exam attempts and activity logs cannot be deleted, and proctoring and exam retention cannot be set below 5 years.
707. **Course reviews** use a fixed 10-item checklist (`src/app/admin/compliance/checklist.ts`); completing a review requires an outcome.
708. **Compliance matrix** data lives in `src/lib/compliance-matrix.json`; `pnpm compliance:matrix` regenerates `docs/COMPLIANCE_MATRIX.md` from the same file, so the admin screen and the inspection document cannot drift.
709. **Receipt numbers** use two formats today: the webhook pipeline issues `SSU/RCPT/<year>/<id>`, the student mock checkout `RCPT/<year>/<seq>`. Both are unique; unify in `src/lib/webhook-routes.ts` and `src/lib/fees-lite.ts` if one format is required.

## Seed data

800. **One password for every demo account** (`Ssu@2026!`), with demo staff pre-marked as MFA-enrolled so demos need no authenticator app. Never seed production with these accounts.
801. **Student emails use `@srisriuniversity.edu.in`** so the Google domain rule passes; until Google OAuth is configured, students sign in with email and password through the Staff tab.
802. **Sample media**: videos point to public test streams (Mux HLS sample, Big Buck Bunny) and PDFs to a W3C dummy PDF; replace them with university content.
803. **Lifecycle coverage**: 4 applicants at APPLICANT, VERIFIED, SHORTLISTED and FEE_PAID; 30 active MBA students; 3 MCA; 1 backlog; 1 graduated; 1 alumni; plus a completed MBA Jan-2026 exam cycle with published results and promotion.
804. **The seed is idempotent**: it upserts by natural keys and recreates demo rows, so `pnpm db:seed` can be re-run (also to reset after `tests/smoke/flows.mjs`, which enrols the shortlisted applicant). It prints a fresh ERP API key each run.

## Integration pass: fixes, hardening & tooling

900. **Group RLS recursion fix** (migration `0007`): policies read memberships through the security-definer helper `lms.my_group_ids()`. Before this, every student query on groups, forums, wikis and chat failed with "infinite recursion detected in policy".
901. **Least privilege on money and admissions** (migration `0008`): invoices, payments, refunds, applications and applicant documents are visible only to the owner and admins; mentors additionally see their mentees' invoices and payments.
902. **Ambiguous embeds fixed**: `submissions` has two foreign keys to `profiles` (student and grader), so queries embed `profiles!submissions_student_id_fkey`; without the hint PostgREST rejects the query.
903. **Icons across the server/client boundary**: admin client buttons and dialogs receive rendered icon elements through shared wrappers (`p1-action-dialog.tsx`, `p2-client.tsx`, `icon-node.tsx`), keeping the `icon={Trash2}` call-site API. Inline server actions replace arrow-function props in server pages, and charts take named formats (`format="inr"`).
904. **Testing tools**: `pnpm rls:audit` runs `select count(*)` on every table as every seeded role and fails on any policy error; `pnpm smoke` signs in as each role and loads every page with real ids; `tests/smoke/flows.mjs` drives the payment webhook, PDFs, REST API and hosted Edge Functions.
905. **Lint policy**: the React Compiler rules introduced in eslint-config-next 16 (`set-state-in-effect`, `purity`, `refs`, `immutability`) are warnings, because the code base uses correct patterns they flag (Date.now() in server components, latest-value refs, render-local accumulators, form-reset effects). All other rules are errors and pass.
906. **Build machine limits**: with 3.6 GB of RAM, Turbopack dev mode runs out of memory after compiling many routes on demand; verification therefore uses the production build (`pnpm build && pnpm start`). Development on a normal machine (8 GB or more) is unaffected.

## v2 review pass (docs/REVIEW_LOG.md)

### Stage 0 — Branding

1000. **Brand sources** were supplied as images in the request, not in `/brand-assets/`; they are stored there as `1727017295704.jpg` (iconic building), `images.jpg` (campus), `Gurudev-Sri-Sri-Ravi-Shankar.jpg` (founder). `scripts/brand-assets.mjs` accepts `.jfif`, `.jpg`, `.png` or `.webp` under the same base names. Change: replace a source and re-run the script.
1001. **Tagline single source** is `platform_settings.tagline`, read only through `getBranding()` (`src/lib/branding.ts`); `DEFAULT_TAGLINE` is an offline fallback. PDFs receive it through `src/lib/pdf-branded.ts`; emails read it over REST in `packages/adapters/src/email/brand.ts` and the Edge sender; the social image renders it at request time.
1002. **Founder text is a DRAFT** written for review (`docs/content/founder.md`). **The university must review and approve it before go-live**; it is editable in Admin → Settings → Branding & content and carries an "approved" flag. The quote block shows a neutral placeholder until an approved quote is entered.
1003. **No vector logo was supplied**, so favicon and PWA icons use a generated "SSU ONLINE" text-mark (`public/brand/ssu-textmark.svg`). The round seal (`ssu-logo.png`) remains the logo in the UI.
1004. **Palette** is derived from the building render: terracotta `#9a3b2e`, sand `#eadbc4`, dusk blue `#24456f`, lamp amber `#d99a3e`. Token names (`maroon`, `gold`) are kept from v1 so components did not change. `src/lib/brand-colors.ts` mirrors them for charts and PDFs. Supersedes entry 17 (old maroon/gold palette and campus photos).
1005. **The building image is the only building image.** Campus imagery is limited to About, Help and Verify, as specified. Non-building photos from v1 (convocation crowd, exam hall) were also removed for a single visual anchor.
1006. **Branding colour pickers removed** from Admin → Settings; colours are design tokens in code and shown read-only, because the pickers never affected the UI.
1007. **Email layout** wraps every email sent through the email adapter; images load from `NEXT_PUBLIC_APP_URL`, so emails show the building only when the app is publicly reachable.
1008. **`Field` labels wrap their control** (`components/ui/input.tsx`) to give every input an accessible name without per-field ids.
1009. **Journey test fast-forward.** `tests/e2e/lifecycle.spec.ts` drives application → shortlist → payment → enrolment → degree → verification through the UI, but compresses the academic years with `fastForwardToDegree()` (backdated enrolment, published passed semesters, cleared dues). Learning, exams and results are covered by the stage tests.
1010. **Entry 304 corrected:** the public tracker unlocks with the tracking ID plus the registered email or mobile (knowledge of both), not an OTP. See Stage 1 for the decision.

### Stage 1 — Public application

1011. **Eligibility criteria shapes**: `src/lib/eligibility.ts` accepts `required_level`/`min_qualification`, `min_percent`/`min_percentage`/`min_graduation_percent`/`min_12th_percent`, `min_percentage_by_level`, and `description`/`note`/`notes`. The minimum applies to the qualifying exam (graduation for PG, 12th for UG) unless a per-level value is set. Supersedes entry 303's implementation (the check now actually applies thresholds).
1012. **OTP limits**: 5 wrong guesses lock a code; at least 30 seconds between codes and at most 5 codes per hour per target. Constants in `src/lib/otp.ts`.
1013. **Tracker unlock stays knowledge-based** (tracking ID + registered email or mobile, 30-day cookie) by design; see 1010. An OTP gate can be added in `app/apply/status/actions.ts` if required.

### Stage 2 — Admissions

1014. **Strict admissions order**: Accept documents → Verify (all accepted) → Shortlist (raises the first-instalment invoice) → Fee (online or offline). Enforced in `app/admin/admissions/actions.ts`; the UI disables out-of-order buttons.
1015. **Queue default** is "Needs review" (APPLICANT + VERIFIED), oldest first; SHORTLISTED applications wait on the applicant's payment and are listed under their own filter.
1016. **Search sanitising**: `safeSearch()` strips `, ( ) % * \ : "` and caps length at 80 before any PostgREST `or()`/`ilike` filter.
1017. **Seeded sample documents** are labelled "SAMPLE DOCUMENT - demo data" PDFs uploaded to `application-docs` for the four seeded applicants only; enrolled students' historic documents have no files.

### Stage 3 — Fees

1018. **Document numbers** come from sequences: `SSU/RCPT/<year>/<6-digit>` and `SSU/INV/<year>/<6-digit>` (migrations 0011, 0012; `src/lib/numbering.ts`). The serial does not reset each year; the year shows when it was issued. Supersedes the v1 formats `RCPT/<year>/<n>` and `SSU/RCPT/<year>/<id>`.
1019. **Refund rules**: total open and processed refunds can never exceed the payment; processing is claimed atomically (`processing` status); an invoice is "refunded" only when processed refunds cover the whole payment.
1020. **Batch instalments** are raised on demand by the OL Cell (not by a scheduled job), from the programme fee structure, with idempotent skipping.

### Stage 4 — Enrolment

1021. **`completeEnrolment()`** (`src/lib/enrolment.ts`) is the single post-enrolment routine and is idempotent: workspace provisioning is skipped once `workspace_email` is set; the welcome is sent once (tracked by `activity_logs.action = 'enrolment.welcome_sent'`).
1022. **Login identity**: with the mock Workspace adapter the LMS login stays on the personal email (so demos work); with a real adapter the auth email moves to the university account and the personal email is kept in `profiles.address.personal_email`.
1023. **Temporary Workspace passwords** are emailed directly to the personal address and never written to `notifications` or logs.
1024. **Edge Function payment webhook** still sends the basic welcome; workspace provisioning and mentor introduction run only on the app path (`/api/webhooks/payments`), which is the registered webhook in production.

### Stage 5 — Student dashboard

1025. **Semester week** is counted from `batch_semesters.start_date`, inclusive of the end date. Week 1 is the first 7 days. The number of weeks is rounded up.
1026. **"Today"** means the viewer's server-local calendar day, plus any class currently in progress. The dashboard lists today's classes and the next 3. Finished classes without a recording are hidden from the dashboard; they are still shown on Live classes.
1027. **Due next** lists unsubmitted assignments of the current semester and published, non-embedded quizzes with no submitted attempt. Overdue items come first.
1028. **Exams fallback.** When no exam rows exist yet, the next `academic_calendar` event of type `exam` (or titled as an examination) is shown, with the note "date sheet not yet published".

### Stage 6 — Learning path

1029. **Course order** is module `order`, then chapter `order`. "Continue" goes to the first unlocked, unfinished chapter in that order.
1030. **Video completion** requires accumulated real watch time of at least 60% of `duration_seconds`, enforced by the `content_progress_guard` trigger. Watch time accumulates across sittings, and seeking does not count. Notes, PDFs and readings are completed by the learner's "Mark as done", which can be undone.
1031. **No quiz on the previous chapter** means every published item of that chapter must be completed. This supersedes the v1 behaviour, which accepted any single item.
1032. **Chapter locks** are a pacing control. They block opening, quizzing and progress for learners, but content metadata stays readable to enrolled students over the API.
1033. **Pace labels shown to learners** are "Ahead of your batch / On track / Catching up". The slow and advanced learner classification (UGC) stays on staff and mentor screens.

### Stage 7 — Timetable & live classes

1034. **Display timezone** is IST (`Asia/Kolkata`) for everyone, on server and client. Datetime-local inputs in admin, faculty and mentor forms are IST wall-clock times.
1035. **Clashes** are a class of the same batch-semester overlapping in time, the same faculty member teaching another batch at an overlapping time, or a holiday covering the IST date. Admins may override with "Move anyway"; the override is logged.
1036. **Change notices** go to learners whose enrolment in the batch is `ACTIVE`, on every move or cancellation of a class that has not yet ended. The reason entered by the admin is included.
1037. **Student Live classes page** lists 14 days ahead in three groups, with the rest of the semester in the calendar. Past classes cover the last 120 days, 20 at a time.

### Stage 8 — Assessment integrity

1038. **Learners never write grades.** Quiz attempts are created by the service role. Learners may change only their answers, before submission and within the time limit plus 2 minutes' grace. Submissions are insert-only, with the deadline, attempt limit and "already graded" checks enforced in the database.
1039. **One question format**, the faculty editor's: options `{key, text}`, `correct` holds keys, true/false is "true"/"false". Migration 0018 normalised the seeded bank.
1040. **Internal marks** count the best attempt of each chapter or subject quiz (in-video checks are formative and excluded), every assignment past its deadline (missing work = 0), and attendance in the learner's own batch only. *Supersedes the v1 averaging.*
1041. **Trusted callers.** Database guards police only PostgREST user sessions. Direct database sessions (migrations, seed, operators) and the service role are trusted.

### Stage 9 — Exams

1042. **The learner's part of an attempt** is `answers`, `scratchpad_data` and `last_saved_at`, writable until min(start + duration, end + grace) + 90 s. Every other column is server-owned.
1043. **Submit is first-come.** Of a manual submit, the auto-submit and a proctor's terminate, exactly one is applied; the others become no-ops.
1044. **Hall-ticket numbers** come from an atomic counter per prefix (`HT/<year>/<programme>/`), seeded from numbers already issued.

### Stage 10 — Results

1045. **Publishing** requires every script of the semester to be submitted or moderated, with none in re-evaluation and no attempt still being written.
1046. **CGPA** = Σ(SGPA × semester credits) ÷ Σ(semester credits) over published semesters (UGC CBCS). *Supersedes the v1 plain average.*
1047. **Re-evaluation** is available for failed subjects, once per subject, within 15 days of publication (`re_evaluation_window_days`). A raised mark updates the subject result, SGPA, backlogs, credits and CGPA immediately. A resulting change of semester outcome is made by an admin override.

### Stage 11 — Certificates

1048. **One valid provisional and one valid degree certificate per enrolment.** A correction is a reissue: the old certificate is revoked, linked to its replacement, and its PDF is kept.
1049. **A revoked certificate's QR** tells verifiers it was revoked, when, and whether a replacement exists. It shows no personal details.

### Stage 12 — Admin configuration

1050. **Session limits are enforced.** Idle timeout is client-side, with a 1-minute warning; activity in any tab counts. The maximum-sessions limit is applied at each sign-in by deleting the user's oldest sessions.
1051. **Settings take effect within 60 seconds** on other server instances (process cache), and immediately on the instance that saved them.
1052. **Enrolment IDs** come from an atomic counter per programme and year. Numbers skipped by a failed enrolment are not reused.

### Stage 13 — Faculty

1053. **Dropout risk is staff-only** (or the learner's own). Dashboards score every learner in one batch call rather than a sample.

### Stage 14 — Supporting roles

1054. **Terminated exam attempts** are not marked; the subject result is `withheld` (counts as not passed) until the UFM committee decides through an admin override.
1055. **Staff write through server actions only.** Learners' quiz attempts and exam attempts have no direct API write path for mentors, evaluators, proctors or faculty.

### Stage 15 — Communications

1056. **Essential messages always use email and SMS:** fees, exams, results, re-evaluation, certificates, class changes, mentor assignment, OTP and security. Learners can turn off email and/or SMS for everything else; the dashboard copy is always kept.
1057. **Profile fields learners cannot change themselves:** roles, active status, email, Aadhaar status, sign-in provider, MFA status (except right after passing MFA), and, once enrolled, date of birth and category.

### Stage 16 — Access & PWA

1058. **Offline scope:** only public pages (help, about, site map, offline; landing and login when not redirected) and brand assets are stored offline. Signed-in pages are never cached, and sign-out purges anything non-public.
1059. **Dark mode is opt-in** (Light by default) and remembered per browser, not per account.

### Stage 17 — Security

1060. **Need-to-know personal data:**
      - Learners see classmates' names and photos only.
      - Staff contact details are visible to the learners they serve.
      - Full profiles are visible to the person, admins, and faculty or mentors for their own learners.
      - Evaluators never see who wrote a script.
1061. **The CSP allows inline scripts** (Next.js boot and the theme script) but no third-party scripts except Razorpay checkout.

### Stages 18–19 — Charts & compliance

1062. **Every chart carries its numbers as a table** ("Show data") and a spoken summary. Charts are never the only way to read a figure.
1063. **Compliance evidence** is the automated test named per matrix item. The matrix is regenerated (`scripts/compliance-evidence.mjs`, `scripts/compliance-matrix.mjs`) whenever a stage changes behaviour.
1064. **The CSP `upgrade-insecure-requests` directive** is emitted only when `NEXT_PUBLIC_APP_URL` is HTTPS.

### Stage 20 — Performance & deployment

1065. **Per-page identity:** the proxy validates the session with Supabase Auth on every request (`getUser`). Server components then trust the locally verified JWT claims (`getClaims`) for the rest of that request.
1066. **Load figures from the review laptop are a baseline, not certification.** The p95 < 800 ms target applies to the bom1 deployment at 2,000 concurrent users.
1067. **Edge Functions were redeployed on 6 Oct 2026 without changing secrets.** Cron schedules and secrets are as configured during the build.

### Application module v3 (13 Oct 2026)

1068. **Aadhaar eKYC through DigiLocker is mandatory and comes first.**
      - It provides the name, DOB and gender, which the applicant cannot edit, and pre-fills the permanent address.
      - Only an opaque token, the eKYC demographics and the time of verification are stored. The Aadhaar number is never stored, not even masked.
      - In mock mode a "test mode" panel simulates the eAadhaar data. With `ADAPTER_IDENTITY=digilocker` the flow redirects to DigiLocker and returns to `/api/apply/digilocker/callback`.
1069. **The ABC / APAAR ID is mandatory before submission.**
      - It must be 12 digits; obvious fakes (repeated digits) are refused.
      - It is unique across live applications from different emails.
      - Enrolment copies it to `profiles.abc_id`, which learners cannot edit; admins can.
      - It cannot be verified against the ABC registry until NAD/ABC API access is granted.
1070. **Entrance tests are programme-aware and optional,** because the seeded MBA criteria say `entrance: none`. A declared test needs a scorecard upload. Applicants must either add a test or tick "not taken".
1071. **CGPA is converted to a percentage for the soft eligibility check:** ×9.5 on a 10-point scale, linear on other scales. Verifiers apply the institution's own formula.
1072. **Final-year graduates may apply,** with "result awaited". Admission is then provisional, the eligibility check shows a warning, and no degree certificate is required.
1073. **Draft cookie `Secure` flag:** set only when the request is HTTPS (`x-forwarded-proto`), so http://localhost / LAN testing keeps the draft. Before this, every step failed with "Use Resume application" on browsers that drop Secure cookies over plain http.
1074. **DigiLocker sign-in state lives in the database** (`identity_sessions`), not server memory, because Vercel instances do not share memory. The callback consumes it once. A replayed or expired callback is refused with "verify again".
1075. **The ABC / APAAR ID is read from DigiLocker issued documents** during eKYC, or later with "Fetch from DigiLocker" on the ABC step. It is only pre-filled: the applicant still confirms and saves it. The match (doctype/name containing ABC or APAAR, or the issuer "Academic Bank of Credits"; 12-digit doc id) must be confirmed against NeGD's documents at onboarding.

### LMS scope v3 (19 Nov 2026)

1076. **Admission is out of scope for this portal for now.**
      - The admission module (`/apply`, `/applicant`, `/pay`, `/admin/admissions`) is archived behind `NEXT_PUBLIC_ADMISSIONS_ENABLED`, which is off by default. The code is kept.
      - The SSU admissions portal creates each learner's login ID (email) and password.
      - It pushes them here through `POST /api/v1/students/import`, with an optional `password` per learner; without one, a set-password email goes out. The admin CSV import has the same `password` column.
      - Setting `NEXT_PUBLIC_ADMISSIONS_PORTAL_URL` points "Apply now" buttons to the external portal.
1077. **Learners and staff sign in with email + password + CAPTCHA.**
      - Forgot password emails a one-time link (`/auth/confirm` → `/reset-password`): valid 1 hour, at most 3 per email per 15 minutes, with the same answer whether or not the account exists.
      - Signed-in users change their password at `/me/security`; the current password is checked.
      - New passwords need at least 8 characters, including a letter and a digit.
1078. **Chapter content is authored by both the OL Cell and the assigned faculty.**
      - Text notes, recorded videos, PDFs, quizzes and live classes, through one content manager.
      - Admins reach it from Programs → Curriculum → Manage content.
      - Faculty are limited to their assigned courses. A text note can be published without a file.
      - "Number of chapters" is entered when adding chapters to a module, which creates Chapter 1…N.
1079. **Live classes can be attached to a chapter.** `sessions.chapter_id` links them. Students of the batch are notified and see the class on the chapter page, with Join opening 15 minutes before the start.
1080. **Promotion opens the next semester.** The batch-semester row is created if it is missing, and learners are notified whether they were promoted, have a backlog, or have completed the programme.
1081. **Degree and provisional certificates need approval before release (maker-checker).**
      - They are issued as `pending_approval`. The super admin, or an admin other than the issuer, approves them.
      - Until approval, the learner cannot see or download the certificate and the QR does not verify.
      - On approval, the learner is emailed (`certificate_issued`, an essential notification) and degree holders become GRADUATED.
1082. **Proctoring stays on the mock adapter until a vendor is contracted.** With the mock adapter, the exam pages fall back to a simulated camera feed when there is no webcam, so the full proctored flow can be tested on any computer. `ADAPTER_PROCTORING=mettl` switches to the vendor and turns the simulation off.
1083. **PGDBA is test data, not a real programme.** It is a 2-semester PG Diploma created by `seed/seed-testing.mjs` (`pnpm db:seed:testing`, re-runnable) to demonstrate Semester 1 → promotion → Semester 2 → degree within one session. It is not a programme decision. Its exams are open for 30 days from each seeding.
1084. **Vercel Hobby schedule while in development.** The app is hosted on the free Vercel plan until production, so `apps/web/vercel.json` runs every job at most once a day: reminders at 06:00 IST in daily mode (each class in the next 24 hours gets one reminder stating how many hours away it is; no 15-minute reminder) and attendance sync at 00:00 IST. The original schedule (reminders every 5 minutes, attendance hourly) is kept in `apps/web/vercel.pro.json`; copy it over `vercel.json` when moving to Vercel Pro. This supersedes the reminder and attendance frequencies in item 204 for the Hobby period.
1085. **No-download policy (task list Dec 2026, items 3 and 7).** Learning material is view-only. Videos and files are streamed by `/api/content/media/<id>` after an access check (RLS + chapter unlock); the source (Google Drive, storage, URL) never reaches the browser, direct navigation is refused, and the player has no download control. PDFs open in an in-portal pdf.js viewer (canvas, no toolbar, right-click and print blocked, watermark with the learner's name and email) instead of the browser's PDF preview. Word/PowerPoint files must be uploaded as PDF. No website can stop screenshots or screen recording; the watermark makes leaks traceable. Video transcripts are the one permitted download.
1086. **Google Drive videos.** A Drive link (drive.google.com/file/d/<id>) is read with the Drive API using a service account (`GOOGLE_SERVICE_ACCOUNT_JSON`, drive.readonly; share the video folder with its email) or an API key for "anyone with the link" files. Streaming goes through the LMS server, so on Vercel it counts toward bandwidth (Hobby: 100 GB/month).
1087. **In-video checkpoints (item 2).** Every new video gets a checkpoint at half its duration (5:00 when the duration is unknown) with a default multiple-choice question (tag `default-checkpoint`, pass mark 0 so it never blocks). Faculty and admins edit the time, question, options and correct answer from the checkpoint chip → Edit in the content manager.
1088. **Quiz types (item 6).** `quizzes.quiz_type`: `chapter_end` (mandatory; the only type that unlocks the next chapter), `video_checkpoint`, `term`, `practice`. A chapter with no end-of-chapter quiz still unlocks when all its content is completed.
1089. **Doubts (item 8).** A learner's question beside a video is a private thread `doubt:<video>:<learner>`; the subject's faculty (batch-specific assignment first) get a notification and email with the learner's name, enrolment ID, batch, subject, chapter and video, and reply from Faculty → Doubts. A burst of messages sends one email per 10 minutes per thread.
1090. **Mentor messages (item 16).** The call option is removed; learner ↔ mentor messages use `dm:<id>:<id>`; mentors reply from Mentor → Messages; each new message notifies the other side by dashboard and email (one per 10-minute burst).
1091. **Exams need an admin switch (item 11).** `exams.enabled` defaults to false for new exams; exams that existed on 16 Dec 2026 and seeded test exams are enabled. Admin → Exams → schedule → Enable/Disable per exam (audited). Hall tickets are no longer shown to learners or admins (item 12); registration numbers are still generated internally.
1092. **Microsoft Teams (item 10).** Meetings are created on the service account `classes@` with `onlineMeetings/createOrGet` (idempotent per LMS session) using its object ID, then options are patched (auto-record, lobby bypass for the organisation). Faculty become co-organisers only if their LMS email is a Microsoft 365 user; otherwise the meeting is created without them. Recordings play through `/api/sessions/<id>/recording` for the batch's learners and staff. Attendance reports need the additional Graph permission `OnlineMeetingArtifact.Read.All`. Teams deletes recordings after 35 days under the ODL-Classes-Policy, so recordings stay playable for 35 days unless the policy is changed to never expire or recordings are archived.
1093. **Transcripts and subtitles (item 9).** `scripts/transcribe-videos.mjs` transcribes each published video once with open-source Whisper (faster-whisper, model `base`, CPU) and stores a timed transcript and WebVTT subtitles. It runs daily on GitHub Actions (`.github/workflows/transcribe-videos.yml`); streaming-only sources (YouTube, HLS) are skipped.
1094. **Forum and group naming (item 15).** "Forums" is shown as "Discussion Forum" and "Groups & Wiki" as "Groups". Course forums are visible to all learners of the course (all intakes) and its faculty; groups only to members. Faculty have a Groups page to take part in groups they belong to.
1095. **Learner insights (items 17, 37, 39).** One engine (`lib/insights`) feeds the learner's own "My progress", the teacher's and mentor's learner page and the admin's "Learning dashboard". XP rewards doing (content, quizzes, classes, forum posts, groups, doubts); levels, a daily streak in India time, nine badges computed live (not stored), a weekday × time-of-day study heatmap, and friendly flags that name who can help: subject trouble → that subject's teacher, inactivity / attendance / backlog → mentor, no mentor → Helpdesk. Learners never see contact details, tickets or threads of others.
1096. **Inactivity alert (item 17).** The daily reminders job tells each mentor about mentees with no sign-in for `inactive_days_threshold` days (default 7), at most once per learner per week.
1097. **Helpcenter and helpdesk (item 24).** `/helpcenter` replaces Student Support and the public Help page for signed-in users; tickets get numbers (SSU-00001), priority and optional subject; the learner, the subject's teachers, the learner's mentor, admins and the `helpdesk` role can read them. Every new ticket emails the learner and the helpdesk team. Separate login: `helpdesk@srisriuniversity.edu.in` (role helpdesk, home `/helpdesk`).
1098. **Idle sign-out (item 25).** Default 240 minutes; the admin setting cannot go below 30. Playing audio/video counts as activity.
1099. **CAPTCHA (item 27).** Built-in, free, self-hosted proof-of-work check (ALTCHA style): the server signs a challenge with HMAC, the browser solves it, each solution works once (`captcha_used`). Cloudflare Turnstile or hCaptcha are used instead when their keys are set.
1100. **Teacher tasks (item 29).** Six default templates (lecture/PDF upload, quiz, forum, CO/PO, question paper, learners at risk) create tasks per subject once or per week/month; doubts and subject tickets become tasks automatically; admins assign tasks and edit templates at Admin → Faculty tasks. Statuses: To do, In progress, On hold, Done, with a remark.
1101. **CO / PO (item 31).** Per subject, editable by its teachers and admins; CO–PO map uses levels 1–3. A CO used in a question paper cannot be deleted.
1102. **Question papers (item 35).** Teacher sets (objective with options / subjective with model answer; marks and CO per question; sections with "attempt all" or "attempt any n", which then requires equal marks) → evaluator (an existing faculty member given the evaluator role for that subject by an admin, never the paper's author) approves or returns with remarks → super admin approves → the paper is sealed into the question bank as exam-only questions and a locked exam paper. Exam-only questions never appear in quizzes, practice sets or the faculty bank, and learners cannot read them (RLS). Only approved papers can be attached to exams. Admins other than the super admin see status only.
1103. **Grace marks (item 34).** Admin proposes (max 20 per subject, reason required) from Results; a super admin who did not request it approves; marks are added to the total (capped at 100), grade and pass status recomputed, learner notified, and promotion re-checked.
1104. **Promotion (item 41).** Learners who clear at least `min_pass_percent` (50) of the semester's papers move up automatically when results are published; the rest are marked backlog and move up when a later result (backlog exam, re-evaluation, grace) takes them over the line. The per-programme "no fee dues" rule still applies until payments are integrated (item 23). The final semester requires every paper cleared for the degree.
1105. **Earlier semesters (item 32).** After promotion, all earlier semesters' content, forums and results stay open (no chapter locks for earlier semesters).
1106. **Mentor allocation (item 40).** New learners get a random mentor among active mentors below the cap; existing allocations are kept.
1107. **Compliance check (item 42).** Renamed from "UGC compliance"; regulatory references remain only where they state a legal fact (e.g. retention). Super admins add, edit and remove university-specific items.
1108. **Four quadrants (item 44).** Each module needs published e-material (PDF/reading), a published video, a module-linked discussion thread and a published self-assessment quiz. Admin → Course coverage audits all programmes; teachers see the strip on each subject. Threads can now be linked to a module. Demo data: every module has a starter discussion; 15 demo modules (BBA, MCA, MBA semester 2) have no question bank yet, so their self-assessment quadrant is shown as missing on purpose.
1109. **Calendars (items 22, 30).** Learners: classes, quizzes with a due date (new optional field), assignments, exams, exam-registration deadlines, holidays, mentor sessions and university events. Teachers: their classes, their subjects' exams/quiz/assignment deadlines, their task due dates, holidays. Fixed-date public holidays for 2026–27 are seeded; lunar-calendar holidays are added by the admin each year.
