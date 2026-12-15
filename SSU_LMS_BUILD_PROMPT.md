# BUILD PROMPT — Sri Sri University Online Learning LMS (UGC Annexure IX compliant)

## 0. How you must work

- Build the **entire application in one continuous run**. Do not stop to ask questions, request confirmation, or present options. Wherever a decision is needed, **make a sensible default, record it, and keep going**.
- Maintain a file **`docs/ASSUMPTIONS.md`** from the very first step. Every assumption, default, simplification, stubbed integration, or deviation from this spec goes there as a numbered entry with: what was assumed, why, where in the code it lives, and how to change it. Update it continuously, not at the end.
- Also maintain **`docs/COMPLIANCE_MATRIX.md`**: one row per checklist item in Section 10 of this prompt, with columns *Item | Status (Built / Integrated-stub / Policy-doc / Not done) | Where (route, table, file, or document)*. This file is what the university will show a UGC inspection team.
- Do not leave TODO placeholders in user-facing flows. If a third-party service is needed and no credentials exist, implement it behind an adapter interface with a **working mock/sandbox implementation** so the flow runs end to end locally, and note it in ASSUMPTIONS.md.
- Prefer simple, boring, maintainable code over clever code. The users are university staff and distance-learning students, many on low-bandwidth mobile connections.
- Finish with a working `README.md` (setup, env vars, seed, run, deploy), seeded demo data, and a passing test suite. At the end, print a summary of what was built, what was stubbed, and the contents of ASSUMPTIONS.md.

## 1. What this is

A single web platform that runs the **complete lifecycle of a distance/online-degree student** at Sri Sri University (SSU) — from public application to degree certificate and alumni status — for **many programs running simultaneously** (e.g. OL MBA, OL MCA, OL BBA), each with multiple batches (intakes), semesters, subjects, faculty, live classes, quizzes, proctored exams, results, promotion, and certification. It must satisfy the UGC checklist for Non-SWAYAM Online Learning Platforms (Section 10), and every checklist item must be demonstrable in the product or in an attached policy document.

Guiding principle: **one student record, one status field, everything is a state transition on it.**

Student status machine:
`APPLICANT → VERIFIED → SHORTLISTED → FEE_PAID → ENROLLED → ACTIVE → EXAM_REGISTERED → RESULT_DECLARED → PROMOTED | BACKLOG → DEGREE_ELIGIBLE → GRADUATED → ALUMNI` (plus `REJECTED`, `WITHDRAWN`, `SUSPENDED`). Every transition is logged with actor, timestamp, and reason.

## 2. Tech stack (fixed)

- **Backend / DB / Auth / Storage:** Supabase (Postgres with Row-Level Security per role, Supabase Auth, Supabase Storage, Edge Functions for webhooks, Microsoft Graph calls, scheduled jobs, PDF generation).
- **Frontend:** Next.js (App Router, TypeScript), Tailwind, a component library (shadcn/ui). Fully responsive; ship as an installable PWA. Must work on Chrome, Firefox, Edge, Android, iOS browsers, desktop.
- **Auth:** Students sign in with Google using their `@srisriuniversity.edu.in` account. Faculty, mentors, evaluators, proctors and admins sign in with email + password and mandatory TOTP MFA. Faculty may also be linked to Microsoft Entra ID accounts. CAPTCHA (hCaptcha or Turnstile) on every login page and on the public application form.
- **Live classes:** Microsoft Teams via Microsoft Graph, meetings created from a single licensed service account, faculty added as co-organiser, students join as guests from a "Join" button. Attendance pulled from the Teams attendance report. Recordings linked from the service account's OneDrive (do not re-host). Faculty may replace the auto-generated link with their own Google Meet / Zoom link.
- **Video content:** chapter videos on a primary streaming host with adaptive bitrate (adapter; default implementation Bunny Stream or Cloudflare Stream) and a **secondary backup host** (adapter; default YouTube-unlisted or Vimeo). Store both URLs per video.
- **Integrations, all behind adapter interfaces with mock implementations:** payment gateway (Razorpay default), SMS (MSG91 default), email (Resend/SES default), Turnitin (LTI/API), remote proctoring SDK (e.g. Mettl / Proctortrack / Talview — implement one adapter and a mock), Aadhaar/identity verification via DigiLocker or a licensed KYC vendor (mock), ERP export/import API, SCORM/xAPI player.
- **Jobs:** scheduled Edge Functions / cron for meeting creation, reminders, deadline notifications, dropout-risk scoring, result processing, backups.

## 3. Roles and what each sees

| Role | Scope |
|---|---|
| **Super Admin** | Everything, including role management and compliance documents |
| **Admin (OL Cell / CDOE)** | Programs, batches, subjects, curriculum, timetables, exams, fees, admissions, users, reports |
| **Faculty** | Own subjects: content, quizzes, assignments, question bank, evaluation, own analytics, own class sessions |
| **Mentor** | Assigned learners (system enforces ≤ 250 per mentor), interaction logs, at-risk flags, mentor group |
| **Evaluator** | Anonymised answer scripts assigned to them, marks entry |
| **Proctor** | Live exam monitoring view, flags, incident reports |
| **Student** | Own dashboard, own program only |
| **Applicant** (pre-login) | Public application form + status tracker |

A single login page; the role determines the landing dashboard. Implement RLS policies so a user can never query data outside their role scope. Support a user holding multiple roles (e.g. faculty who is also a mentor).

## 4. Data model (implement as Postgres migrations with RLS)

Core:
- `programs` (code, name, level, duration_semesters, total_credits, fee_structure, eligibility_criteria, promotion_rules JSON, degree_rules JSON, active)
- `batches` (program_id, intake label e.g. "Jul-2026", start_date, end_date, status)
- `semesters` (program_id, number, credits_required)
- `batch_semesters` (batch_id, semester_id, start_date, end_date, exam_window_start, exam_window_end)
- `subjects` (program_id, semester_id, code, name, credits, type: core/elective/project)
- `subject_faculty` (subject_id, batch_id, faculty_id)
- `modules` (subject_id, order, title, description)
- `chapters` (module_id, order, title, prerequisite_chapter_id, unlock_rule JSON, estimated_hours)
- `content_items` (chapter_id, type: video/pdf/doc/ppt/audio/scorm/link/reading, title following `Unit-Topic-Seq` convention, primary_url, backup_url, file_ref, version, is_downloadable, published_at, duration)
- `content_versions` (content_item_id, version, file_ref, changed_by, change_note)
- `question_bank` (subject_id, chapter_id, type: mcq/true_false/match/short/long, difficulty, body JSON, answer JSON, marks, tags, created_by)
- `quizzes` (chapter_id or subject_id, title, question selection rules JSON, randomise, attempts_allowed, pass_percent, time_limit, is_embedded_in_video, video_timestamp)
- `assignments` (subject_id, title, instructions, rubric JSON, due_at, resubmission_rule JSON, turnitin_enabled, max_marks)
- `submissions` (assignment_id, student_id, file_ref, submitted_at, attempt_no, similarity_score, similarity_report_url, marks, rubric_scores JSON, feedback, graded_by)
- `quiz_attempts` (quiz_id, student_id, started_at, submitted_at, answers JSON, score, passed)

People & enrolment:
- `profiles` (auth user id, role(s), name, email, mobile, photo, address, DOB, gender, category, aadhaar_verified boolean, aadhaar_ref token only — never store the raw number, identity_provider)
- `applications` (program_id, batch_id, applicant details JSON, academic_history JSON, documents JSON, consent_accepted_at, privacy_version, status, remarks, tracking_id)
- `application_documents` (application_id, type, file_ref, verification_status, verifier_id, remark)
- `enrolments` (student_id, program_id, batch_id, enrolment_id e.g. `SSU/OL/MBA/2026/0001`, current_semester, status, status_history JSON)
- `mentor_assignments` (mentor_id, student_id, batch_id, active)
- `mentor_interactions` (mentor_id, student_id, channel, note, occurred_at)
- `groups` and `group_members` (batch/tutorial/mentor/project groups)

Timetable & classes:
- `timetable_templates` (batch_semester_id, weekly grid JSON)
- `sessions` (batch_semester_id, subject_id, faculty_id, starts_at, ends_at, provider: teams/meet/zoom/custom, join_url, teams_meeting_id, recording_url, status)
- `attendance` (session_id, student_id, joined_at, left_at, duration_minutes, source: teams_report/manual)

Assessment & results:
- `exam_schedules` (batch_semester_id, name, registration_open/close, type: term_end/backlog/supplementary)
- `exams` (exam_schedule_id, subject_id, starts_at, ends_at, duration, paper_id, proctoring_config JSON, max_marks, pass_marks)
- `papers` (subject_id, title, generation_rules JSON, question_ids JSON, set_no, created_by, locked)
- `exam_registrations` (exam_id, student_id, hall_ticket_no, hall_ticket_pdf_ref)
- `exam_attempts` (exam_id, student_id, started_at, submitted_at, answers JSON, scratchpad_data JSON, proctoring_session_id, device_info JSON, ip, flags JSON, status)
- `evaluations` (exam_attempt_id, evaluator_id, marks JSON, total, moderated_by, status)
- `results` (enrolment_id, batch_semester_id, subject_id, internal_marks, external_marks, total, grade, grade_points, status: pass/fail/absent)
- `semester_results` (enrolment_id, batch_semester_id, sgpa, credits_earned, outcome: promoted/backlog, published_at)
- `certificates` (enrolment_id, type: marksheet/provisional/degree, pdf_ref, qr_token, issued_at, verification_url)

Money:
- `fee_heads`, `invoices`, `payments` (gateway, order_id, payment_id, amount, status, receipt_pdf_ref), `refunds` (workflow status, approver)

Platform:
- `announcements` (scope: global/program/batch/subject, channels: dashboard/email/sms, schedule)
- `notifications` (user_id, type, payload, read_at, delivered_channels)
- `forum_threads`, `forum_posts` (per subject; likes, replies, faculty-pinned)
- `chat_messages` (student–faculty on video pages, student–student in groups)
- `blogs_journals` (student reflective journal entries per subject), `wikis` (collaborative doc per group with revision history)
- `content_feedback` (content_item_id, student_id, like/dislike, rating, comment)
- `activity_logs` (user_id, role, action, entity_type, entity_id, ip, user_agent, device_fingerprint, created_at) — **every meaningful action writes here**; this table feeds audit trails, IP tracking, and all analytics
- `academic_calendar` (batch_id, event type, date, notify_before_days)
- `compliance_documents` (checklist_section, title, file_ref, version, approved_by, effective_from)
- `help_articles` and `site_map` content
- `proctoring_sessions` (exam_attempt_id, vendor, session_ref, video_ref, flags JSON, retention_until = exam date + 5 years, legal_hold)

Add indexes, foreign keys, `created_at/updated_at`, soft-delete where sensible, and a `data_retention` policy table.

## 5. Student lifecycle — build every stage end to end

### Stage 1 — Public application (no login)
- Route `/apply/[programCode]`. Multi-step form: Program & batch → Personal details → Academic history (10th, 12th, graduation, with marks) → Documents upload (photo, signature, ID proof, marksheets, category certificate) → Declaration + explicit data-privacy consent (versioned text) → Review → Submit.
- Mobile OTP and email verification required before submission. CAPTCHA on the form.
- Aadhaar capture: collect via the identity-verification adapter (DigiLocker/KYC mock); store only a verification token and `aadhaar_verified` flag.
- Save-and-resume with a tracking ID. Public status page `/apply/status/[trackingId]`.
- Eligibility auto-check against `programs.eligibility_criteria` with a soft warning.

### Stage 2 — Verification & shortlisting (Admin)
- Admissions queue with filters, document previewer, per-document accept/reject with remark, "request re-upload" (notifies applicant), bulk shortlist/reject, remarks history.
- Every status change sends SMS + email + dashboard notification.

### Stage 3 — Fees
- Shortlisted applicant logs in (Google or email OTP) and sees a fee card with breakup and due date. Checkout via payment adapter; webhook marks invoice paid; auto-generated receipt PDF; status → `FEE_PAID`.
- Instalment support per program fee structure. Refund request → admin approval → adapter refund → ledger entry. Full fee ledger per student.

### Stage 4 — Enrolment
- Automatic on `FEE_PAID`: generate enrolment ID (configurable pattern), create/link the student's Google Workspace identity (adapter; mock provisioning), send welcome email with LMS login instructions, generate ID card PDF, assign to batch, assign a mentor (least-loaded mentor under 250), status → `ENROLLED` then `ACTIVE` on batch start.
- **Bulk CSV/XLSX import** by admin that creates students directly at this stage (with validation report and downloadable error file).

### Stage 5 — Learning dashboard (Student home)
Show: program, batch, current semester, semester start/end dates, credits earned/required, fee status, mentor name + contact button, **today's and upcoming live classes with a Join button that appears 15 minutes before start**, next quiz/assignment/exam due, announcements, progress per subject, academic calendar strip, unread forum/chat counts.
- Subjects → Modules → Chapters. Chapter page = video (primary URL, automatic fallback to backup URL on failure), notes/PDFs, reading material, embedded in-video quiz checkpoints, end-of-chapter quiz, faculty chat panel beside the video, like/dislike/comment/rating on each content item, download button only if `is_downloadable`.
- **Prerequisite / adaptive release**: next chapter unlocks only when unlock_rule is met (default: previous chapter quiz passed at `pass_percent`). Admin/faculty can override per student.
- Personalised learning path: recommend revision chapters based on failed quiz questions' tags; mark students as fast/slow learners based on completion velocity vs batch median.
- Low-bandwidth mode toggle: audio-only stream, compressed PDFs, reduced imagery.
- Discussion forum per subject, reflective journal per subject, group wiki, peer-review assignments, group projects with breakout groups.
- Help page (`/help`) explaining platform navigation, learning flow, assessment rules; site map (`/sitemap`) and a visual "study flow" diagram.

### Stage 6 — Live classes
- Admin builds a weekly timetable template per batch-semester; "Generate sessions" creates all dated sessions for the semester (respecting academic-calendar holidays).
- Scheduled job creates Teams meetings via Graph from the service account for sessions in the next 7 days, sets faculty as co-organiser, stores join URL. Faculty can replace the link with a custom Meet/Zoom URL.
- Join button on student dashboard; attendance synced from the Teams attendance report after the session; manual attendance override for faculty.
- Recording URL (OneDrive share link) attached to the session automatically when available; sessions list with "Watch recording".
- Live chat during sessions (in-portal side chat), live audio-only sessions supported by the same flow.
- Reminders: 24h and 15min before via SMS/email/push.

### Stage 7 — Assessment
- Continuous evaluation: chapter quizzes (auto-graded), assignments (rubric grading, Turnitin similarity report visible to faculty, resubmission rules, deadlines with reminders), forum participation score, attendance percentage. Internal marks computed per configurable weightage.
- Term-end: exam schedule → student registration window → hall ticket PDF → **exam engine**:
  - Question types: MCQ, true/false, match the following, short answer, long answer (rich text), file upload.
  - Randomised paper generation from the question bank by rules (chapter coverage, difficulty mix, marks), multiple sets.
  - Timer, autosave every 15 seconds, section navigation, question palette, **scratchpad/drawing canvas** saved with the attempt, resume on disconnect within a grace window.
  - Pre-exam checks: identity verification step (photo capture + ID + Aadhaar-verified flag), biometric/face-match via the proctoring adapter, device & browser check, IP and device fingerprint recorded.
  - Proctoring adapter integration: AI monitoring, eye/gaze tracking, multiple-face/tab-switch/audio flags, live proctor view, incident reports. Mock adapter must simulate flags so the flow is testable.
  - Auto-grading for objective questions; evaluator queue for subjective ones with anonymised scripts, marks entry, moderation by faculty/admin, re-evaluation request workflow.
- Results: compute internal + external, grades and grade points per program grading scheme, SGPA/CGPA, publish per batch-semester, marksheet PDF, results visible on student dashboard.
- **Promotion engine**: evaluate `programs.promotion_rules` (e.g. minimum credits, max backlogs, no fee dues) → `PROMOTED` (advance `current_semester`) or `BACKLOG` (register for backlog exams in the next window). Admin override with reason.

### Stage 8 — Degree & alumni
- Eligibility checker against `degree_rules` (all semesters passed, project/viva done, no dues, minimum duration met).
- Provisional certificate and degree certificate PDFs with a QR code and unique token; public verification page `/verify/[token]` showing name, program, enrolment ID, issue date, and validity. Certificates are hashed and hash stored.
- Status → `GRADUATED` → `ALUMNI` with read-only access to content and downloads.

## 6. Admin workspace (must make "many programs at once" trivial)

- Program builder: details, semesters, credits, fee structure with instalments, eligibility criteria, grading scheme, promotion rules, degree rules, certificate template.
- Curriculum builder: subjects per semester, modules, chapters; **clone curriculum from a previous batch**; assign faculty per subject per batch.
- Batch management: create intake, set semester dates, exam windows, academic calendar.
- Timetable builder (weekly grid UI) → generate sessions; bulk reschedule; holiday handling.
- Exam management: schedules, exams, paper assignment, proctoring config, evaluator assignment, moderation, result publishing, re-evaluation handling.
- Admissions queue (Stage 2), fee management & refunds, bulk student import, user & role management, mentor assignment with load warning at 250.
- Announcements (dashboard/email/SMS) with scheduling; academic calendar notifications.
- Reports & exports (CSV/XLSX/PDF): enrolment, attendance, engagement, performance, progress, dropout risk, fee collection, exam summary, mentor coverage — everything a UGC/NIRF report needs.
- **Compliance section**: upload/manage policy documents per checklist section (privacy policy, consent text, data retention policy, server location statement, backup & DR plan, uptime SLA, load/stress test report, scalability & concurrent-user statement, cost-optimisation strategy, faculty training policy, MOOC design workshop records, content development SOP, OL Cell org chart, technical support structure, academic governance, course quality framework, periodic review mechanism, continuous improvement plan). Render the `COMPLIANCE_MATRIX` live in the admin UI with links to the screen or document that satisfies each item. Generate seed versions of every policy document as reasonable drafts so the section is never empty.
- Platform settings: branding, enrolment-ID pattern, notification templates, download permissions defaults, retention periods, integration credentials (masked).

## 7. Faculty workspace

- My subjects → content manager: chapter-wise upload of PDF/DOC/PPT/MP3/MP4/SCORM/xAPI; enforce naming convention `Unit-Topic-Sequence`; version history with rollback; publish/unpublish; set downloadable flag; set primary + backup video URLs (or upload and let the adapter push to both hosts).
- Question bank and quiz builder for all five question types; embed quiz checkpoints at video timestamps; set unlock rules per chapter.
- Assignment builder with rubrics, deadlines, resubmission rules, Turnitin toggle.
- Question paper builder with randomisation rules, sets, preview, lock.
- Evaluation queue; Turnitin reports; moderation.
- Class sessions: view schedule, join as co-organiser, replace link, mark attendance manually, attach recording.
- Faculty analytics dashboard: per student content consumption, watch time, quiz performance, fast/slow learner flags, inactive students (no login > N days), engagement score, forum activity, at-risk list; export.
- Forum moderation, chat, announcements to own subject.

## 8. Mentor, Evaluator, Proctor workspaces

- Mentor: my learners list (with risk flags), log interactions (call/email/chat/meeting), mentor group chat, schedule mentor sessions (Teams), escalation to admin, view learner progress. Dashboard shows learner count vs 250 cap.
- Evaluator: assigned scripts (anonymised), marks entry with rubric, submit for moderation.
- Proctor: live exam sessions grid from proctoring adapter, flag review, incident notes, terminate attempt with reason.

## 9. Cross-cutting requirements

- **Security:** HTTPS only, RLS on every table, role-wise access control, MFA for staff, CAPTCHA, session limits, rate limiting, secure file storage with signed URLs, secrets in env vars, encrypted at rest. Never store raw Aadhaar numbers.
- **Audit:** `activity_logs` written on login/logout, content view, download, quiz/assignment/exam events, grading, admin changes, with IP, user agent, device fingerprint. Admin log viewer with filters and export.
- **Data retention:** proctoring sessions and exam data retained minimum 5 years (enforced by `retention_until`; purge job never deletes before that); configurable for other data; legal-hold flag.
- **Privacy:** published privacy policy page, consent capture with version, student data export ("download my data"), server-location statement page.
- **Notifications:** unified service with dashboard + email + SMS + web push; templates editable by admin.
- **Accessibility & UX:** WCAG AA basics, keyboard navigable, clear icons and labels, visuals over text, minimal jargon, consistent layout, empty states with guidance, mobile-first. Include a diagram/infographic style for study-flow pages.
- **Reliability:** health endpoint, structured logging, error tracking hook, scheduled DB backups (Supabase PITR noted), backup video host failover, uptime page. Include a k6 (or similar) load-test script and a `docs/LOAD_TEST.md` template.
- **Scalability:** stateless frontend, DB indexes, pagination everywhere, CDN for static assets, documented concurrent-user assumptions in ASSUMPTIONS.md and a cost-optimisation note.
- **Four-quadrant compliance:** every subject page visibly organised into Video lectures / Reading material / Self-assessment / Discussion.
- **Internationalisation-ready** strings, English only for now.
- **API layer:** documented REST endpoints (OpenAPI) for ERP, examination system, proctoring, payment gateway, and Turnitin integration points, with API keys and scopes.

## 10. UGC checklist — implement or document every item

Map each of these in `docs/COMPLIANCE_MATRIX.md`. Items marked *(policy)* are satisfied by a document in the Compliance section; everything else must be built or integrated (mock allowed, noted in ASSUMPTIONS.md).

**A1 User management:** role-based auth (Admin/Faculty/Mentor/Student/Evaluator/Proctor); email + mobile verification; Aadhaar integration; CAPTCHA on login & registration; user profiling (academic, demographic, enrolment); personalised dashboard; student lifecycle Admission→Learning→Assessment→Certification→Alumni; SSO (Google/Entra); activity logs (login, content access, assessments); IP tracking; API integration with ERP, examination system, proctoring tools, payment gateway, Turnitin.
**A2 Course content:** upload PDF, DOC/PPT, MP3/MP4, SCORM/xAPI; cloud video hosting (primary named); backup/alternate video host; chapter-wise and unit-wise structuring; naming `Unit + Topic + Sequence`; meaningful video index; content version control; 24×7 availability; download permissions on/off.
**A3 Personalised learning:** learning paths; prerequisite before next unit; adaptive release; skill-gap analysis; fast/slow learner identification; faculty analytics dashboard.
**B Collaboration:** course-wise forums; live chat (student–student, student–faculty); faculty chat embedded on video pages; group creation (batch/tutorial/mentor); peer-to-peer tools; announcements via SMS/Email/Dashboard; academic calendar notifications; help page covering navigation, learning flow, assessment rules.
**C Assignments & quizzes:** online assignment creation; submission portal; rubric grading; auto & manual evaluation; MCQ, True/False, Match, Short, Long; drawing/scratchpad in exams; deadlines & reminders; resubmission rules.
**D Accessibility & mobile:** responsive; Android; iOS; desktop/laptop; Chrome/Firefox/Edge; low-bandwidth optimisation.
**E Security & privacy:** HTTPS/SSL; secure server location defined *(policy + settings page)*; privacy policy published; student consent mechanism; proctored exam data retention ≥ 5 years; role-wise access control; audit trails & logs.
**F UI/UX:** simple navigation; attractive interface; clear icons & labels; text + visuals balanced; reduced word-heavy content; diagrams/infographics/flowcharts; site map / study flow.
**G Storage & reliability:** content production workflow *(policy)*; cloud provider named; streaming service identified; backup mechanism; high uptime assurance *(policy + status page)*; load testing conducted *(script + report template)*.
**H Synchronous:** live video conferencing; live audio sessions; live chat during sessions; attendance tracking.
**I Asynchronous:** forums; blogs/reflective journals; wikis/collaborative documents.
**J Engagement:** interactive videos; embedded quizzes in videos; like/dislike/comment; content quality feedback tool; group projects; breakout rooms (Teams breakout + in-portal project groups).
**K Peer group:** social media share (optional, off by default); group activity tools; peer-review assignments.
**L Communities & research:** internal learning communities (cross-program groups); external expert interaction provision (guest sessions/webinars module); collaboration methodology *(policy)*.
**M Mentorship:** mentor assignment module; 1 mentor per 250 learners enforced; mentor dashboard; mentor–student interaction logs.
**N Dashboards:** student, faculty, mentor, admin; analytics for engagement, performance, progress, dropout risk.
**O1 Proctoring:** online proctoring; eye-tracking; AI monitoring; biometric verification before exam; Aadhaar-based authentication; IP & device tracking.
**O2 Exam management:** question bank; randomised papers; scheduling; online registration; auto grading; manual valuation; grade generation with continuous evaluation.
**P Plagiarism:** Turnitin embedded; similarity report auto-generated; faculty access to reports.
**Q Payments:** online fee payment; receipt generation; refund workflow.
**R Scalability:** scalability defined; max concurrent users specified; stress testing done; cost-optimisation strategy *(policy + ASSUMPTIONS)*.
**S Four quadrants:** video lectures; reading material; self-assessment; discussion forum.
**T Certification:** online certificate generation; secure verification; QR/digital authentication.
**U Faculty training:** training policy; MOOC design workshops; content development SOP; faculty engagement monitoring (analytics on faculty activity); student motivation mechanisms (badges, streaks, progress nudges).
**V Organisational setup:** OL Cell/CDOE team; technical support team (support ticket module + helpdesk contacts); academic governance; SOPs *(policy)*.
**W Quality assurance:** course quality framework; periodic review mechanism (course review workflow with checklist and dates); student feedback loop (end-of-subject and end-of-semester feedback forms feeding faculty analytics); continuous improvement plan *(policy)*.
**Inspection "must comply" items (make these prominent and easy to demo):** eye-tracking in proctoring; interactive videos; faculty analytics for learner speed; help page + site map; clear video naming & chapter grouping; Aadhaar + CAPTCHA; proctoring data retention 5 years; biometric verification; scratchpad in exams; Turnitin embedded; backup video tool; engagement analytics for faculty.

## 11. Deliverables and structure

```
/apps/web                 Next.js app (all roles)
/supabase/migrations      schema + RLS + functions
/supabase/functions       edge functions (graph, payments webhook, notifications, jobs, pdf)
/packages/adapters        payment, sms, email, video, proctoring, turnitin, identity, erp, scorm — each with real + mock impl
/packages/pdf             receipts, hall tickets, marksheets, certificates, ID cards
/docs/ASSUMPTIONS.md      living assumptions log
/docs/COMPLIANCE_MATRIX.md
/docs/ARCHITECTURE.md     diagrams (Mermaid), data model, integration map
/docs/API.md / openapi.yaml
/docs/policies/*.md       draft policy documents for every (policy) item
/docs/LOAD_TEST.md + /load/*.js
/docs/USER_GUIDES/        student, faculty, admin, mentor quick guides (feed the in-app Help page)
/seed                     demo data: 3 programs (MBA, MCA, BBA), 2 batches each, full curriculum for one MBA semester, 40 students at various lifecycle stages, faculty, mentors, timetable, one completed exam cycle with results, one graduated student with a verifiable certificate
/tests                    unit + integration + e2e (Playwright) covering the full student journey from application to certificate
README.md
```

- Every role must have a seeded demo login listed in the README.
- Provide a one-command local setup (`pnpm setup && pnpm dev`) that runs against Supabase local and all mock adapters, so the complete lifecycle can be walked through with no external credentials.
- Provide deployment notes for Vercel + Supabase cloud and a `.env.example` listing every integration variable.

## 12. Definition of done

1. A demo student can be walked from `/apply` to a verifiable degree certificate entirely in the UI using seed data and mock adapters.
2. Admin can create a brand-new program, curriculum, batch, timetable and exam schedule without touching code.
3. Faculty can upload content, build quizzes and papers, and evaluate.
4. Every row in `COMPLIANCE_MATRIX.md` has a status other than "Not done", or an explicit ASSUMPTIONS entry explaining why.
5. Tests pass; README works from a clean machine.
6. Final message lists: what was built, what is mocked and needs real credentials, and the full ASSUMPTIONS.md.

Do not pause for input at any point. Begin now.
