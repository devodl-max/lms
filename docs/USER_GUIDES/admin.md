# Admin (OL Cell / CDOE) Quick Guide

This guide is for Admissions, Examination, Fee, Program Coordination and Platform Administration staff using the Admin workspace. It covers sign-in, each sidebar area, the student lifecycle as the OL Cell runs it, and common questions.

## Getting started

**Sign-in method.** Staff sign in at `/login` with University email and password, the CAPTCHA, and a 6-digit authenticator code. **MFA is mandatory**; set it up on first login and store the recovery codes. The Super Admin assigns roles at `/admin/users`; a user can hold several roles (for example Faculty + Mentor) and switches between workspaces from the top bar. Super Admin passes every permission check; Admin users are scoped by the modules they are given.

**Roles in the Admin workspace.** Admin (OL Cell) covers programs, batches, subjects, curriculum, timetables, exams, fees, admissions, users and reports. Super Admin additionally manages roles, platform settings and compliance documents.

## Navigation

| Item | Route | What it does |
|---|---|---|
| Dashboard | `/admin` | Pipeline counts by lifecycle status, today's sessions, open tickets, fee collection, pending admissions, exam windows, mentor load warnings |
| Admissions | `/admin/admissions` | Application queue with filters, document previewer, per-document accept/reject with remark, request re-upload, bulk shortlist/reject, remarks history |
| Students | `/admin/students` | Student records, status history, mentor, fees, results; bulk CSV/XLSX import with validation report and error file; manual status transition with reason |
| Programs | `/admin/programs` | Program builder: semesters, credits, fee structure and instalments, eligibility, grading scheme, promotion and degree rules, certificate template; curriculum builder (subjects, modules, chapters); clone curriculum from a previous batch; assign faculty per subject per batch |
| Batches | `/admin/batches` | Create intakes, semester dates, exam windows, academic calendar events and holidays |
| Timetable | `/admin/timetable` | Weekly grid per batch-semester; generate sessions; bulk reschedule; holiday handling |
| Exams | `/admin/exams` | Exam schedules, registration windows, exams per subject, paper assignment and sets, proctoring configuration, evaluator allocation, moderation, hall-ticket generation |
| Results & Promotion | `/admin/results` | Process results, review result sheet, publish per batch-semester, run promotion, backlog lists, overrides with reason, re-evaluation handling |
| Fees & Refunds | `/admin/fees` | Fee heads, invoices, instalments, payment reconciliation, receipts, refund approvals, ledgers |
| Mentors | `/admin/mentors` | Mentor assignment with load bar and warning at 250, reassignment, coverage report |
| Users & Roles | `/admin/users` | Create staff users, assign roles, reset MFA, deactivate; API keys and scopes for ERP, exam system, proctoring, Turnitin |
| Announcements | `/admin/announcements` | Global/program/batch/subject announcements by dashboard, email, SMS; scheduling; academic-calendar notifications |
| Reports | `/admin/reports` | Enrolment, attendance, engagement, performance, progress, dropout risk, fee collection, exam summary, mentor coverage, faculty engagement, course reviews; CSV/XLSX/PDF export |
| Compliance (UGC) | `/admin/compliance` | Policy documents per checklist section with version, approver and effective date; live compliance matrix with links to the screen or document that satisfies each item |
| Audit Logs | `/admin/audit` | Activity log viewer with filters by user, action, entity, IP and date; export |
| Support Tickets | `/admin/support` | Helpdesk queue, triage, assignment, SLA ageing |
| Settings | `/admin/settings` | Branding, enrolment-ID pattern, notification templates, download defaults, retention periods, server-location statement, concurrent-user figures, integration credentials (masked) |

## Running the student lifecycle

Every student has one status; every change is a logged transition with actor, time and reason (`/admin/students` → History).

1. **APPLICANT → VERIFIED.** In Admissions, open an application, preview each document, accept or reject with a remark, or request re-upload (the applicant is notified by SMS, email and status page). When all documents are accepted the status becomes VERIFIED.
2. **VERIFIED → SHORTLISTED / REJECTED.** Shortlist individually or in bulk; rejections need a reason. Notifications are automatic.
3. **SHORTLISTED → FEE_PAID.** The applicant pays online; the Razorpay webhook marks the invoice paid and generates the receipt. If a payment is captured but the invoice shows unpaid, use "Replay webhook" in Fees.
4. **FEE_PAID → ENROLLED → ACTIVE.** Enrolment runs automatically: enrolment ID from the pattern in Settings, Google Workspace account, ID card, batch assignment, mentor assignment (least-loaded under 250). ACTIVE is set on the batch start date by the nightly job. Bulk import creates students directly at ENROLLED.
5. **ACTIVE → EXAM_REGISTERED.** Create the exam schedule and open registration; hall tickets are generated for registered students.
6. **EXAM_REGISTERED → RESULT_DECLARED.** After evaluation and moderation, process results, review the sheet, obtain Examination Board sign-off, publish.
7. **RESULT_DECLARED → PROMOTED / BACKLOG.** Run promotion; the engine applies the program's rules (default ≥ 50 percent credits, ≤ 2 backlogs, no dues). Override only with a reason.
8. **DEGREE_ELIGIBLE → GRADUATED → ALUMNI.** The eligibility checker runs after the final semester; generate provisional and degree certificates; the student becomes ALUMNI with read-only access.
9. **SUSPENDED / WITHDRAWN** are set manually with a reason from the student record; refunds follow SOP-06.

## Setting up a new program and batch

1. Programs → New: details, semesters, credits, fee structure with instalments, eligibility, grading scheme, promotion and degree rules, certificate template.
2. Curriculum: subjects per semester, then modules and chapters; or **Clone curriculum** from an existing batch and edit.
3. Batches → New intake: start and end dates, semester dates, exam windows, holidays.
4. Assign faculty per subject per batch; assign mentors; check the mentor load bar.
5. Timetable: fill the weekly grid, generate sessions; Teams meetings are created by the job 7 days ahead.
6. Open admissions by activating the program; the public form at `/apply/[programCode]` goes live.

## Examinations checklist

Exam schedule approved by the Examination Board → papers locked by faculty → proctoring configuration confirmed (AI monitoring, eye-tracking, face match, tab-switch limit, audio) → evaluators allocated → hall tickets generated → mock exam → exam-day support room staffed → flags reviewed at `/proctor` → evaluation and moderation → results processed and published → promotion run → legal hold on any disputed attempt.

## FAQs

**A mentor is at 250 learners.** The assign action is blocked; add or reassign mentors in `/admin/mentors`.

**How do I change a retention period?** Settings → Retention; proctoring and exam data cannot be set below 5 years.

**Where do I upload a new policy version?** Compliance → the relevant section → "New version" with approver and effective date; the old version stays in history.

**A student says a payment was debited but shows unpaid.** Fees → find the invoice → Replay webhook; if the gateway shows no capture, ask the student to wait for the bank reversal or raise a refund.

**How do I export data for UGC/NIRF?** Reports → choose the report and period → Export.

**Who can see audit logs?** Admin and Super Admin; every view of the audit log is itself logged.
