# Architecture — SSU Online & Distance Learning Platform

Sri Sri University, Cuttack. One platform that runs the complete lifecycle of an online-degree student across many programs and batches. Guiding principle: **one student record, one status field, everything is a state transition on it.**

## 1. System overview

- **Frontend**: Next.js 16 App Router (React 19, TypeScript, Tailwind 4, shadcn/ui) on Vercel, installable PWA, server components by default, edge middleware in `src/proxy.ts`.
- **Backend**: Supabase in AWS ap-south-1 (Mumbai): Postgres with Row-Level Security, Auth (Google OAuth for students, email + password + TOTP for staff, optional Microsoft Entra for faculty), Storage with signed URLs, Edge Functions for webhooks, Microsoft Graph calls, scheduled jobs and PDF generation.
- **Adapters** (`packages/adapters`): payment (Razorpay), SMS (MSG91), email (Resend/SES), video (Bunny Stream) and videoBackup (YouTube unlisted), proctoring (vendor SDK), turnitin, identity (DigiLocker/KYC), meetings (Microsoft Graph), workspace (Google Workspace provisioning), erp, scorm. Each has a real and a mock implementation selected by `ADAPTER_*` environment variables.
- **PDFs** (`packages/pdf`): receipts, hall tickets, marksheets, certificates, ID cards.

### 1.1 Component diagram

```mermaid
flowchart LR
  subgraph Users
    ST[Student / Applicant]
    FA[Faculty]
    ME[Mentor]
    EV[Evaluator]
    PR[Proctor]
    AD[Admin / Super Admin]
    PUB[Public: verify, status, apply]
  end

  subgraph Vercel["Vercel (edge + bom1 functions)"]
    WEB[Next.js app<br/>/student /faculty /admin /mentor /evaluator /proctor<br/>/apply /verify /help /sitemap /status]
    MW[proxy.ts middleware<br/>session + role routing]
    API[/api/v1 REST (API keys)<br/>/api/webhooks<br/>/api/health/]
  end

  subgraph Supabase["Supabase (AWS ap-south-1, Mumbai)"]
    AUTH[Auth<br/>Google OAuth, Entra, TOTP MFA]
    PG[(Postgres + RLS<br/>66 tables, RPC functions)]
    STO[Storage<br/>documents, PDFs, SCORM<br/>signed URLs]
    EF[Edge Functions<br/>webhooks, Graph, jobs, PDF]
  end

  subgraph External
    BUNNY[Bunny Stream + CDN<br/>primary video]
    YT[YouTube unlisted<br/>backup video]
    TEAMS[Microsoft Teams / Graph<br/>live classes, attendance, recordings]
    GW[Google Workspace<br/>student identity]
    RZP[Razorpay]
    PROC[Proctoring vendor<br/>AI, gaze, face match]
    TII[Turnitin]
    KYC[DigiLocker / KYC]
    MSG[MSG91 SMS]
    MAIL[Resend / SES email]
    ERP[University ERP]
  end

  Users --> MW --> WEB
  PUB --> WEB
  WEB --> AUTH
  WEB --> PG
  WEB --> STO
  WEB --> API
  API --> PG
  EF --> PG
  EF --> STO
  WEB -. adapters .-> BUNNY
  WEB -. adapters .-> YT
  EF -. adapters .-> TEAMS
  EF -. adapters .-> GW
  WEB -. adapters .-> RZP
  RZP -- webhook --> API
  WEB -. adapters .-> PROC
  PROC -- webhook --> API
  WEB -. adapters .-> TII
  TII -- webhook --> API
  WEB -. adapters .-> KYC
  EF -. adapters .-> MSG
  EF -. adapters .-> MAIL
  ERP -- API key --> API
```

## 2. Student lifecycle state machine

Every transition is written to `status_transitions` (actor, timestamp, reason) by `transition_application` / `transition_enrolment`, and mirrored in `activity_logs`.

```mermaid
stateDiagram-v2
  [*] --> APPLICANT: /apply submitted (OTP, email, CAPTCHA, consent v1.0)
  APPLICANT --> VERIFIED: all documents accepted (Admin)
  APPLICANT --> REJECTED: documents rejected / ineligible
  VERIFIED --> SHORTLISTED: shortlist (single or bulk)
  VERIFIED --> REJECTED: not shortlisted
  SHORTLISTED --> FEE_PAID: payment webhook marks invoice paid
  SHORTLISTED --> WITHDRAWN: applicant withdraws
  FEE_PAID --> ENROLLED: enrol_from_application (ID, Workspace, ID card, mentor)
  ENROLLED --> ACTIVE: batch start date (nightly job)
  ACTIVE --> EXAM_REGISTERED: registers in exam window (no dues)
  EXAM_REGISTERED --> RESULT_DECLARED: process_results + publish
  RESULT_DECLARED --> PROMOTED: run_promotion rules met
  RESULT_DECLARED --> BACKLOG: rules not met
  PROMOTED --> ACTIVE: next semester begins
  BACKLOG --> EXAM_REGISTERED: backlog / supplementary registration
  BACKLOG --> ACTIVE: continues next semester with backlog
  PROMOTED --> DEGREE_ELIGIBLE: final semester, check_degree_eligibility passes
  DEGREE_ELIGIBLE --> GRADUATED: degree certificate issued
  GRADUATED --> ALUMNI: convocation / read-only access
  ACTIVE --> SUSPENDED: disciplinary / dues (Admin, reason)
  SUSPENDED --> ACTIVE: reinstated
  ACTIVE --> WITHDRAWN: student withdraws (refund SOP)
  EXAM_REGISTERED --> SUSPENDED: malpractice finding
  ALUMNI --> [*]
  REJECTED --> [*]
  WITHDRAWN --> [*]
```

## 3. Integration map

```mermaid
flowchart TD
  subgraph Platform
    APP[Next.js app + Edge Functions]
    ADP[packages/adapters<br/>real or mock per ADAPTER_* env]
  end
  APP --> ADP
  ADP -->|create order, refund| RZP[Razorpay]
  RZP -->|/api/webhooks/payments| APP
  ADP -->|upload, HLS URL| BUNNY[Bunny Stream]
  ADP -->|upload unlisted| YT[YouTube Data API]
  ADP -->|createOnlineMeeting, attendanceReports, OneDrive share| GRAPH[Microsoft Graph]
  ADP -->|create user, reset| GWS[Google Workspace Admin SDK]
  ADP -->|start session, flags, face match| PROC[Proctoring SDK]
  PROC -->|/api/webhooks/proctoring| APP
  ADP -->|submit, similarity report| TII[Turnitin API / LTI]
  TII -->|/api/webhooks/turnitin| APP
  ADP -->|verify, token| KYC[DigiLocker / KYC vendor]
  ADP -->|OTP, notices| MSG[MSG91]
  ADP -->|transactional email| MAIL[Resend / SES]
  ADP -->|import/export students, fees, results| ERP[University ERP]
  ERP -->|/api/v1 with API key + scopes| APP
  EXAMSYS[External exam system] -->|/api/v1/exams| APP
  APP -->|/api/health| MON[Uptime monitor / status page]
```

API keys with scopes are stored in `api_keys`; every external call and webhook is logged to `activity_logs`. Mock adapters log what they "sent" so the full lifecycle runs locally with no credentials.

## 4. Data model summary (from `supabase/migrations/0002_core_tables.sql`)

| Domain | Tables | Notes |
|---|---|---|
| Identity and roles | `profiles`, `otp_codes`, `push_subscriptions`, `api_keys` | `profiles.roles[]` supports multiple roles; Aadhaar stored as token + `aadhaar_verified` only |
| Academic structure | `programs`, `batches`, `semesters`, `batch_semesters`, `subjects`, `subject_faculty` | Program JSON: `fee_structure`, `eligibility_criteria`, `promotion_rules`, `degree_rules`, `grading_scheme`, `internal_weightage` |
| Content | `modules`, `chapters`, `content_items`, `content_versions`, `content_progress`, `chapter_unlocks`, `content_feedback` | `Unit-Topic-Sequence` naming; primary + backup URL; `unlock_rule` JSON (default previous quiz passed) |
| Assessment (continuous) | `question_bank`, `quizzes`, `quiz_attempts`, `assignments`, `submissions` | Quiz defaults 3 attempts / 40 percent; resubmission rule JSON (1 resubmission, 10 percent late penalty, 3 days); Turnitin fields on `submissions` |
| Admissions and enrolment | `applications`, `application_documents`, `enrolments`, `status_transitions` | `enrolments.status` is the single lifecycle status; `status_transitions` is the audit of every change |
| Mentoring and groups | `mentor_assignments`, `mentor_interactions`, `groups`, `group_members` | `assign_mentor` enforces the 250 cap (`platform_settings.mentor_cap`) |
| Timetable and live classes | `academic_calendar`, `timetable_templates`, `sessions`, `attendance`, `session_chat` | `generate_sessions` respects holidays; Teams meeting IDs and recording URLs on `sessions` |
| Examinations and results | `exam_schedules`, `papers`, `exams`, `exam_registrations`, `exam_attempts`, `evaluations`, `results`, `semester_results`, `certificates`, `proctoring_sessions` | `exam_attempts` holds answers, `scratchpad_data`, device info, IP and flags; `proctoring_sessions.retention_until` = exam date + 5 years with `legal_hold`; `certificates` carry hash and QR token |
| Fees | `fee_heads`, `invoices`, `payments`, `refunds` | Razorpay order/payment IDs; receipt PDF refs; refund approver |
| Communication and community | `announcements`, `notifications`, `notification_templates`, `forum_threads`, `forum_posts`, `chat_messages`, `journals`, `wikis`, `wiki_revisions` | Per-subject forums, faculty chat on video pages, reflective journals, group wikis with history |
| Quality and support | `feedback_forms`, `course_reviews`, `badges`, `support_tickets`, `help_articles` | Feed the Course Quality Framework and Periodic Review Mechanism |
| Platform and compliance | `activity_logs`, `compliance_documents`, `data_retention`, `platform_settings` | `activity_logs` written on every meaningful action with IP, user agent and device fingerprint |

Key RPC functions: `log_activity`, `transition_application`, `transition_enrolment`, `assign_mentor`, `mentor_load`, `enrol_from_application`, `chapter_unlocked`, `grade_quiz_attempt`, `auto_grade_exam_attempt`, `compute_internal_marks`, `grade_for`, `process_results`, `run_promotion`, `check_degree_eligibility`, `learner_velocity`, `dropout_risk`, `generate_sessions`, `clone_curriculum`, `export_my_data`, `purge_expired_data`, `verify_certificate`, `student_dashboard`.

## 5. Security model

| Control | Implementation |
|---|---|
| Transport | HTTPS only (Vercel + Supabase enforce TLS 1.2+); HSTS |
| Authentication | Students: Google OAuth restricted to `@srisriuniversity.edu.in`. Staff (faculty, mentor, evaluator, proctor, admin, super_admin): email + password + mandatory TOTP MFA; optional Microsoft Entra ID for faculty. Applicants: email OTP for fee payment |
| CAPTCHA | hCaptcha / Turnstile on every login page and the public application form |
| Authorisation | Row-Level Security on every table (`0003_rls.sql`): students see only their own rows and their program/batch; faculty only their subjects/batches; mentors only assigned learners; evaluators only anonymised assigned scripts; proctors only live sessions; admin by scope; `super_admin` passes every check. Server code uses the RLS client by default; `createAdminClient()` (service role) only after `requireRole()` |
| Session | Supabase JWT in HTTP-only cookies; session limits and device list at `/me/security`; sign-out everywhere |
| Rate limiting | Per IP and per user on login, OTP, application form and `/api/*` |
| Files | Private Storage buckets; short-lived signed URLs; download only when `is_downloadable`; Bunny token authentication for video |
| Secrets | Environment variables on Vercel/Supabase; service-role key never shipped to the browser; adapter credentials masked in Settings |
| Data minimisation | Aadhaar never stored; card data stays with Razorpay |
| Audit | `activity_logs` on login/logout, content view/download, quiz/assignment/exam events, grading, admin changes; viewer at `/admin/audit` |
| Retention | `data_retention` policy table; `retention_until` and `legal_hold`; purge job never deletes exam data under 5 years |
| Encryption | At rest (AES-256, Supabase/AWS) and in transit |

## 6. Scheduled jobs (Supabase Edge Functions / cron)

| Job | Schedule (IST) | Purpose |
|---|---|---|
| `sessions.create_meetings` | Hourly | Create Teams meetings for sessions in the next 7 days; set faculty co-organiser; store join URL |
| `sessions.sync_attendance` | Every 30 min after session end | Pull Teams attendance report into `attendance`; attach recording link |
| `notify.reminders` | Every 5 min | 24 h and 15 min class reminders; assignment deadline reminders (48 h, 2 h); exam reminders |
| `notify.dispatch` | Every minute | Send queued notifications via email/SMS/push with provider rate limits |
| `enrolment.activate` | Daily 00:30 | ENROLLED → ACTIVE on batch start; ID cards; welcome emails |
| `analytics.dropout_risk` | Daily 01:30 | `dropout_risk` and `learner_velocity` scoring; mentor alerts |
| `exams.hall_tickets` | On registration close | Generate hall ticket PDFs |
| `results.process` | On demand (Admin) | `process_results`, `run_promotion`, marksheet PDFs |
| `retention.purge` | Daily 02:30 | `purge_expired_data()` honouring 5-year exam minimum and legal holds |
| `backup.weekly` | Sunday 02:00 | Logical dump to University S3 (in addition to Supabase PITR and daily snapshots) |
| `video.healthcheck` | Every 15 min | Probe sample primary video URLs; raise incident if > 5 percent fail |
| `status.probe` | Every minute | Health probe results for `/status` |

## 7. Deployment topology

```mermaid
flowchart LR
  DEV[Developer / CI<br/>GitHub Actions: typecheck, lint, vitest, Playwright] -->|merge to main| VERCEL[Vercel project<br/>preview per PR, production on main<br/>functions region bom1]
  DEV -->|supabase db push| SUPA[Supabase project<br/>ap-south-1 Mumbai<br/>Postgres, Auth, Storage, Edge Functions]
  VERCEL --> CDN[Vercel Edge Network<br/>static assets, images, middleware]
  VERCEL <--> SUPA
  SUPA --> BK[Daily snapshots 30 d<br/>PITR 7 d<br/>Weekly dump to University S3]
  VERCEL --> MON[Uptime probes<br/>error tracking<br/>/status page]
  LOCAL[Local: pnpm setup && pnpm dev<br/>Supabase local + mock adapters] -.same migrations.-> SUPA
```

Environments: **local** (Supabase CLI, all mock adapters, seed data), **staging** (Vercel preview + Supabase staging project, mock or sandbox adapters, used for load tests), **production** (Vercel production + Supabase Pro in ap-south-1, real adapters). Deployments are blocked during exam blackout windows (see *Uptime SLA*). Rollback is a Vercel redeploy of the previous build plus, if needed, a reversible migration.
