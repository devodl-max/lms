# UGC Compliance Matrix — SSU Online (Non-SWAYAM Online Learning Platform)

Generated 2026-11-19 from `apps/web/src/lib/compliance-matrix.json`; the live version is at **Admin → Compliance (UGC)** (`/admin/compliance`).

**Status key:** *Built* — working in the product · *Integrated-stub* — implemented behind an adapter with a working mock, real vendor credentials needed for production · *Policy-doc* — satisfied by a published policy document (`/policies/<slug>`, source in `docs/policies/`).

**Reviewed:** 2026-11-19 (v2 review, see docs/REVIEW_LOG.md). 69 items carry an automated test as evidence.

**Totals:** 139 items — Built: 106 · Integrated-stub: 11 · Policy-doc: 22 · Not done: 0

## Inspection must-comply items

| Item | Status | Where to demo |
|---|---|---|
| Aadhaar integration | Integrated-stub | Aadhaar verified via DigiLocker on the admissions portal; aadhaar_verified flag pushed with the learner and shown at the proctored pre-exam identity check (/exam/[examId]/checks); identity adapter (DigiLocker) retained |
| CAPTCHA on login & registration | Built | /login (Student and Staff tabs) · /forgot-password (Turnstile/hCaptcha or mock) |
| Backup / alternate video host | Built | content_items.backup_url · automatic player fallback on /student/subjects/.../chapters/[chapterId] |
| Chapter-wise and unit-wise structuring | Built | Subjects → Modules → Chapters (/faculty/subjects/[subjectId]) |
| Naming convention Unit + Topic + Sequence | Built | validContentName (U1-Topic-01) enforced in content manager |
| Fast / slow learner identification | Built | learner_velocity() · /faculty/analytics |
| Faculty analytics dashboard | Built | /faculty/analytics |
| Help page (navigation, learning flow, assessment rules) | Built | /help |
| Drawing / scratchpad in exams | Built | /exam/[examId]/room scratchpad canvas (saved with attempt) |
| Proctored exam data retention ≥ 5 years | Built | proctoring_sessions.retention_until · /admin/compliance/retention |
| Site map / study flow | Built | /sitemap · /help |
| Interactive videos | Built | In-video quiz checkpoints on the chapter player |
| Analytics: engagement, performance, progress, dropout risk | Built | /faculty/analytics · /admin/reports · dropout_risk() |
| Eye-tracking | Integrated-stub | gaze_away flags from proctoring adapter · /proctor/attempts/[attemptId] |
| Biometric verification before exam | Integrated-stub | /exam/[examId]/checks face match |
| Turnitin embedded | Integrated-stub | Turnitin adapter on assignment submit |

## A1 — User management

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Role-based authentication (Admin/Faculty/Mentor/Student/Evaluator/Proctor) | Built | /login · RLS policies (supabase/migrations/0003_rls.sql) · /admin/users<br>**v2:** Least-privilege staff writes; need-to-know profiles (Stages 14, 17) | tests/e2e/stage-14-roles.spec.ts · tests/e2e/stage-17-security.spec.ts |
| Email + mobile verification | Built | SSU admissions portal (OTP at application) · email ownership re-proved by the LMS forgot-password link (/forgot-password) · admission module archived in the LMS (NEXT_PUBLIC_ADMISSIONS_ENABLED)<br>**v2:** OTP throttle + lockout after 5 wrong codes (Stage 1)<br>**v3:** v3 (Nov 2026): admissions run on the separate SSU admissions portal; accounts arrive via POST /api/v1/students/import or admin CSV import. | tests/e2e/auth-password.spec.ts |
| Aadhaar integration ★ | Integrated-stub | Aadhaar verified via DigiLocker on the admissions portal; aadhaar_verified flag pushed with the learner and shown at the proctored pre-exam identity check (/exam/[examId]/checks); identity adapter (DigiLocker) retained<br>**v3:** v3 (Nov 2026): admissions run on the separate SSU admissions portal; accounts arrive via POST /api/v1/students/import or admin CSV import. | tests/e2e/journey-pgdba.spec.ts |
| CAPTCHA on login & registration ★ | Built | /login (Student and Staff tabs) · /forgot-password (Turnstile/hCaptcha or mock)<br>**v3:** Students sign in with login ID (email) + password; forgot / reset / change password added. | tests/e2e/public.spec.ts · tests/e2e/auth-password.spec.ts |
| User profiling (academic, demographic, enrolment) | Built | /me/profile · /admin/students/[enrolmentId]<br>**v2:** Privileged profile fields locked; DOB/category locked after enrolment (Stage 15) | tests/e2e/stage-15-communications.spec.ts |
| Personalised dashboard | Built | /student · /faculty · /mentor · /admin<br>**v2:** Today panel: semester week, next class, due next (Stage 5) | tests/e2e/stage-05-dashboard.spec.ts |
| Student lifecycle Admission → Learning → Assessment → Certification → Alumni | Built | Enrolment (portal feed) → learning → proctored exam → results → promotion (next semester opens) → degree issued → approved → download · status_transitions timeline<br>**v3:** Degree certificates now need maker-checker approval before release; learner emailed on approval. | tests/e2e/journey-pgdba.spec.ts |
| SSO (Google / Entra ID) | Built | /login Student tab (Google, domain-restricted) · Entra link in /admin/users — _Providers must be enabled in the Supabase dashboard_ |  |
| Activity logs (login, content access, assessments) | Built | activity_logs · /admin/audit | tests/e2e/stage-08-assessment.spec.ts |
| IP tracking | Built | /admin/audit (IP panel) · /me/security |  |
| API integration with ERP, exam system, proctoring, payment gateway, Turnitin | Built | /api/v1/* · /api/webhooks/* · docs/API.md · docs/openapi.yaml |  |

## A2 — Course content

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Upload PDF, DOC/PPT, MP3/MP4, SCORM/xAPI | Built | /faculty/subjects/[subjectId] content manager | tests/e2e/stage-06-learning.spec.ts |
| Cloud video hosting (primary named) | Integrated-stub | Video adapter: Bunny Stream (primary) · docs/policies/server-location-statement |  |
| Backup / alternate video host ★ | Built | content_items.backup_url · automatic player fallback on /student/subjects/.../chapters/[chapterId] |  |
| Chapter-wise and unit-wise structuring ★ | Built | Subjects → Modules → Chapters (/faculty/subjects/[subjectId]) | tests/e2e/stage-06-learning.spec.ts |
| Naming convention Unit + Topic + Sequence ★ | Built | validContentName (U1-Topic-01) enforced in content manager |  |
| Meaningful video index | Built | content_items.video_index · clickable timestamps on chapter page |  |
| Content version control | Built | content_versions · rollback in content manager |  |
| 24×7 availability | Policy-doc | /policies/uptime-sla · /status |  |
| Download permissions on/off | Built | content_items.is_downloadable · platform default in /admin/settings<br>**v2:** Platform default for new content now applies (Stage 12) | tests/e2e/stage-12-admin-config.spec.ts |

## A3 — Personalised learning

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Learning paths | Built | /student/subjects/[subjectId] personalised path panel<br>**v2:** Continue follows module → chapter order (Stage 6) | tests/e2e/stage-06-learning.spec.ts |
| Prerequisite before next unit | Built | chapter_unlocked() · locked chapters on student pages<br>**v2:** Locks enforced in the database, incl. quizzes and progress (Stage 6) | tests/e2e/stage-06-learning.spec.ts |
| Adaptive release | Built | chapters.unlock_rule · faculty per-student override (chapter_unlocks) | tests/e2e/stage-06-learning.spec.ts |
| Skill-gap analysis | Built | Revision recommendations from failed-question tags (/student/subjects/[subjectId]) |  |
| Fast / slow learner identification ★ | Built | learner_velocity() · /faculty/analytics<br>**v2:** Learner-facing pace wording; risk model fixed (Stages 6, 13) | tests/e2e/stage-13-faculty.spec.ts |
| Faculty analytics dashboard ★ | Built | /faculty/analytics | tests/e2e/stage-13-faculty.spec.ts · tests/e2e/stage-18-charts.spec.ts |

## B — Collaboration

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Course-wise discussion forums | Built | /student/forums · /faculty/forums |  |
| Live chat (student–student, student–faculty) | Built | /student/groups/[groupId] chat · /student/mentor DM |  |
| Faculty chat embedded on video pages | Built | Chat panel beside the video on the chapter page |  |
| Group creation (batch / tutorial / mentor) | Built | /admin/batches/[batchId] groups · auto batch group on enrolment |  |
| Peer-to-peer tools | Built | Groups, wiki, peer review |  |
| Announcements via SMS / Email / Dashboard | Built | /admin/announcements · /faculty/announcements · /student/announcements<br>**v2:** Class change notices; learner email/SMS preferences (Stages 7, 15) | tests/e2e/stage-07-timetable.spec.ts · tests/e2e/stage-15-communications.spec.ts |
| Academic calendar notifications | Built | academic_calendar.notify_before_days · jobs-reminders · /student/calendar |  |
| Help page (navigation, learning flow, assessment rules) ★ | Built | /help | tests/e2e/public.spec.ts · tests/e2e/stage-16-access.spec.ts |

## C — Assignments & quizzes

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Online assignment creation | Built | /faculty/assignments/new | tests/e2e/stage-08-assessment.spec.ts |
| Submission portal | Built | /student/assignments/[assignmentId]<br>**v2:** Deadline, attempt limit and grading state enforced in the database (Stage 8) | tests/e2e/stage-08-assessment.spec.ts |
| Rubric-based grading | Built | /faculty/assignments/[assignmentId]/submissions | tests/e2e/stage-08-assessment.spec.ts |
| Automatic and manual evaluation | Built | grade_quiz_attempt · auto_grade_exam_attempt · /evaluator/scripts | tests/e2e/stage-08-assessment.spec.ts · tests/e2e/stage-10-results.spec.ts |
| MCQ, True/False, Match, Short, Long | Built | /faculty/questions · quiz runner · exam room<br>**v2:** One question format; MCQ/True-False grading fixed (Stage 8) | tests/e2e/stage-08-assessment.spec.ts |
| Drawing / scratchpad in exams ★ | Built | /exam/[examId]/room scratchpad canvas (saved with attempt) | tests/e2e/stage-09-exam.spec.ts |
| Deadlines & reminders | Built | assignments.due_at · jobs-reminders |  |
| Resubmission rules | Built | assignments.resubmission_rule (attempts, late days, penalty) | tests/e2e/stage-08-assessment.spec.ts |

## D — Accessibility & mobile

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Responsive design | Built | Mobile-first Tailwind layout, mobile drawer navigation | tests/e2e/stage-05-dashboard.spec.ts · tests/e2e/public.spec.ts |
| Android | Built | Installable PWA (manifest + service worker) |  |
| iOS | Built | Installable PWA (apple-touch icon, standalone) |  |
| Desktop / laptop | Built | Desktop sidebar layout |  |
| Chrome / Firefox / Edge | Built | Standard web platform; Playwright e2e on Chromium + Pixel profile |  |
| Low-bandwidth optimisation | Built | Sidebar low-bandwidth toggle (audio-only video, imagery off) | tests/e2e/stage-05-dashboard.spec.ts |

## E — Security & privacy

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| HTTPS / SSL | Built | HSTS header (next.config.ts) · Vercel TLS<br>**v2:** HSTS + Content-Security-Policy (Stage 17) | tests/e2e/stage-17-security.spec.ts |
| Secure server location defined | Policy-doc | /server-location · /policies/server-location-statement · /admin/settings |  |
| Privacy policy published | Policy-doc | /privacy |  |
| Student consent mechanism | Built | Consent captured on the admissions portal · proctoring consent at /exam/[examId]/checks (versioned) · /policies/student-consent-text<br>**v3:** v3 (Nov 2026): admissions run on the separate SSU admissions portal; accounts arrive via POST /api/v1/students/import or admin CSV import. | tests/e2e/stage-09-exam.spec.ts |
| Proctored exam data retention ≥ 5 years ★ | Built | proctoring_sessions.retention_until · /admin/compliance/retention |  |
| Role-wise access control | Built | RLS on every table · requireRole guards<br>**v2:** API probe: no leaks across 5 roles + 4 storage buckets (Stage 17) | tests/e2e/stage-17-security.spec.ts |
| Audit trails & logs | Built | /admin/audit | tests/e2e/stage-14-roles.spec.ts |

## F — UI/UX

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Simple navigation | Built | Role sidebars, breadcrumbs<br>**v2:** Skip link; WCAG 2.1 AA (axe) light and dark (Stage 16) | tests/e2e/stage-16-access.spec.ts |
| Attractive interface | Built | SSU theme with campus imagery |  |
| Clear icons & labels | Built | lucide icons on every nav item and tile | tests/e2e/stage-16-access.spec.ts |
| Text + visuals balanced | Built | Tile/stat-card dashboards |  |
| Reduced word-heavy content | Built | Visual dashboards, status pills |  |
| Diagrams / infographics / flowcharts | Built | /help study-flow infographic · landing journey strip<br>**v2:** Charts with text summaries and data tables (Stage 18) | tests/e2e/stage-18-charts.spec.ts |
| Site map / study flow ★ | Built | /sitemap · /help | tests/e2e/public.spec.ts |

## G — Storage & reliability

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Content production workflow | Policy-doc | /policies/content-development-sop |  |
| Cloud provider named | Policy-doc | /policies/server-location-statement (Supabase on AWS ap-south-1, Vercel) |  |
| Streaming service identified | Policy-doc | Bunny Stream primary, YouTube backup (server-location statement) |  |
| Backup mechanism | Policy-doc | /policies/backup-and-disaster-recovery-plan (PITR) |  |
| High uptime assurance | Policy-doc | /policies/uptime-sla · /status · /api/health |  |
| Load testing conducted | Policy-doc | load/student-journey.js · /policies/load-and-stress-test-report — _Report template: paste results from a real `pnpm load` run_ |  |

## H — Synchronous learning

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Live video conferencing | Integrated-stub | Microsoft Teams via Graph (meetings adapter) · /student/classes | tests/e2e/stage-07-timetable.spec.ts |
| Live audio sessions | Built | sessions.audio_only · audio-only badge |  |
| Live chat during sessions | Built | session_chat |  |
| Attendance tracking | Built | jobs-sync-attendance · /faculty/sessions/[sessionId]/attendance | tests/e2e/stage-07-timetable.spec.ts |

## I — Asynchronous learning

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Discussion forums | Built | /student/forums |  |
| Blogs / reflective journals | Built | /student/journal |  |
| Wikis / collaborative documents | Built | /student/groups/[groupId] wiki with revision history |  |

## J — Engagement

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Interactive videos ★ | Built | In-video quiz checkpoints on the chapter player |  |
| Embedded quizzes in videos | Built | quizzes.is_embedded_in_video + video_timestamp<br>**v2:** In-video checkpoints can no longer answer chapter quizzes (Stage 8) | tests/e2e/stage-08-assessment.spec.ts |
| Like / dislike / comment | Built | content_feedback widget on each content item |  |
| Content quality feedback tool | Built | Star rating + /student/feedback |  |
| Group projects | Built | Project groups + group assignments |  |
| Breakout rooms | Integrated-stub | In-portal project groups; Teams breakouts via meetings adapter createBreakoutRooms |  |

## K — Peer group

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Social media share (optional, off by default) | Built | /admin/settings social_share toggle (default off)<br>**v2:** Setting now gates 'Add to LinkedIn' on certificates (Stage 12) | tests/e2e/stage-12-admin-config.spec.ts |
| Group activity tools | Built | Groups: chat, wiki, files |  |
| Peer-review assignments | Built | assignments.peer_review · /student/assignments/[assignmentId] | tests/e2e/stage-08-assessment.spec.ts |

## L — Communities & research

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Internal learning communities (cross-program) | Built | Community groups (/student/groups) |  |
| External expert interaction (guest sessions / webinars) | Built | Guest sessions in /faculty/sessions |  |
| Collaboration methodology | Policy-doc | /policies/collaboration-methodology |  |

## M — Mentorship

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Mentor assignment module | Built | assign_mentor() · /admin/mentors | tests/e2e/stage-04-enrolment.spec.ts |
| 1 mentor per 250 learners enforced | Built | platform_settings.mentor_cap · load warning in /admin/mentors |  |
| Mentor dashboard | Built | /mentor |  |
| Mentor–student interaction logs | Built | /mentor/interactions<br>**v2:** Mentor log is mentor-write only; IST times (Stages 14, 17) | tests/e2e/stage-14-roles.spec.ts |

## N — Dashboards

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Student dashboard | Built | /student | tests/e2e/stage-05-dashboard.spec.ts |
| Faculty dashboard | Built | /faculty | tests/e2e/stage-13-faculty.spec.ts |
| Mentor dashboard | Built | /mentor |  |
| Admin dashboard | Built | /admin<br>**v2:** Admissions funnel; at-risk over all learners (Stage 18) | tests/e2e/stage-18-charts.spec.ts |
| Analytics: engagement, performance, progress, dropout risk ★ | Built | /faculty/analytics · /admin/reports · dropout_risk()<br>**v2:** dropout_risk() fixed — it never ran before v2 (Stage 13) | tests/e2e/stage-13-faculty.spec.ts · tests/e2e/stage-18-charts.spec.ts |

## O1 — Proctoring

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Online proctoring | Integrated-stub | Proctoring adapter (Mettl real, mock default) · /proctor<br>**v2:** Atomic flags; terminated attempts withheld (Stages 9, 14) | tests/e2e/stage-09-exam.spec.ts · tests/e2e/stage-14-roles.spec.ts |
| Eye-tracking ★ | Integrated-stub | gaze_away flags from proctoring adapter · /proctor/attempts/[attemptId] |  |
| AI monitoring | Integrated-stub | Multiple-face / tab-switch / audio flags · /proctor live grid |  |
| Biometric verification before exam ★ | Integrated-stub | /exam/[examId]/checks face match | tests/e2e/stage-09-exam.spec.ts |
| Aadhaar-based authentication | Built | aadhaar_verified flag shown in pre-exam identity check |  |
| IP & device tracking | Built | exam_attempts.ip / device_info · activity_logs | tests/e2e/stage-09-exam.spec.ts |

## O2 — Exam management

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Question bank | Built | /faculty/questions |  |
| Randomised papers | Built | /faculty/papers (rules, sets, lock) | tests/e2e/stage-09-exam.spec.ts |
| Exam scheduling | Built | /admin/exams<br>**v2:** Exam times entered in IST (Stage 14) | tests/e2e/stage-07-timetable.spec.ts · tests/e2e/stage-09-exam.spec.ts |
| Online registration | Built | /student/exams (hall ticket PDF)<br>**v2:** Hall-ticket numbers unique under concurrency (Stage 9) | tests/e2e/stage-09-exam.spec.ts |
| Auto grading | Built | auto_grade_exam_attempt() | tests/e2e/stage-08-assessment.spec.ts · tests/e2e/stage-09-exam.spec.ts |
| Manual valuation | Built | /evaluator/scripts (anonymised) · moderation in /faculty/evaluation<br>**v2:** Blind marking enforced in the API (Stage 17) | tests/e2e/stage-10-results.spec.ts |
| Grade generation with continuous evaluation | Built | compute_internal_marks + process_results · /admin/results<br>**v2:** Internal marks fair; credit-weighted CGPA; publish waits for marking (Stages 8, 10) | tests/e2e/stage-10-results.spec.ts |

## P — Plagiarism

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Turnitin embedded ★ | Integrated-stub | Turnitin adapter on assignment submit |  |
| Similarity report auto-generated | Integrated-stub | submissions.similarity_score / report_url | tests/e2e/stage-08-assessment.spec.ts |
| Faculty access to reports | Built | /faculty/assignments/[assignmentId]/submissions · /faculty/evaluation | tests/e2e/stage-08-assessment.spec.ts |

## Q — Payments

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Online fee payment | Integrated-stub | Razorpay adapter · /student/fees (admission fee collected on the admissions portal)<br>**v3:** v3 (Nov 2026): admissions run on the separate SSU admissions portal; accounts arrive via POST /api/v1/students/import or admin CSV import. | tests/e2e/stage-03-fees.spec.ts |
| Receipt generation | Built | /api/receipts/[paymentId] (PDF) | tests/e2e/stage-03-fees.spec.ts |
| Refund workflow | Built | /student/fees request → /admin/fees/refunds approve/process | tests/e2e/stage-03-fees.spec.ts |

## R — Scalability

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Scalability defined | Policy-doc | /policies/scalability-and-concurrent-user-statement |  |
| Max concurrent users specified | Policy-doc | platform_settings.concurrent_users · scalability statement |  |
| Stress testing done | Policy-doc | load/student-journey.js · /policies/load-and-stress-test-report<br>**v2:** Concurrency stress on exam writes (Stage 9); load test (Stage 20) | tests/e2e/stage-09-exam.spec.ts |
| Cost-optimisation strategy | Policy-doc | /policies/cost-optimisation-strategy |  |

## S — Four quadrants

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Video lectures | Built | Video quadrant on /student/subjects/[subjectId] | tests/e2e/stage-06-learning.spec.ts |
| Reading material | Built | Reading quadrant<br>**v2:** Notes/PDFs count towards progress via Mark as done (Stage 6) | tests/e2e/stage-06-learning.spec.ts |
| Self-assessment | Built | Self-assessment quadrant (quizzes, assignments) | tests/e2e/stage-08-assessment.spec.ts |
| Discussion forum | Built | Discussion quadrant |  |

## T — Certification

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Online certificate generation | Built | /admin/results/degrees: issue → approve (super admin / second admin) → /student/certificates download · @ssu/pdf · QR /verify<br>**v3:** Approval step before release; pending certificates do not verify. | tests/e2e/journey-pgdba.spec.ts · tests/e2e/stage-11-certificates.spec.ts |
| Secure verification | Built | /verify/[token] · certificates.sha256<br>**v2:** Reissue / revoke with a public trail (Stage 11) | tests/e2e/stage-11-certificates.spec.ts |
| QR / digital authentication | Built | QR code on every certificate and marksheet | tests/e2e/stage-11-certificates.spec.ts |

## U — Faculty training & motivation

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Faculty training policy | Policy-doc | /policies/faculty-training-policy |  |
| MOOC design workshops | Policy-doc | /policies/mooc-design-workshop-records |  |
| Content development SOP | Policy-doc | /policies/content-development-sop |  |
| Faculty engagement monitoring | Built | /faculty/analytics (my activity) · /admin/reports faculty activity |  |
| Student motivation (badges, streaks, nudges) | Built | badges · streak on /student · dropout nudges | tests/e2e/stage-05-dashboard.spec.ts |

## V — Organisational setup

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| OL Cell / CDOE team | Policy-doc | /policies/ol-cell-organisation-chart |  |
| Technical support team (tickets + helpdesk) | Built | /student/support · /admin/support · /policies/technical-support-structure | tests/e2e/stage-05-dashboard.spec.ts |
| Academic governance | Policy-doc | /policies/academic-governance |  |
| SOPs | Policy-doc | /policies/sops |  |

## W — Quality assurance

| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |
|---|---|---|---|
| Course quality framework | Policy-doc | /policies/course-quality-framework |  |
| Periodic review mechanism (workflow with checklist and dates) | Built | /admin/compliance/reviews · /policies/periodic-review-mechanism |  |
| Student feedback loop | Built | /student/feedback → /faculty/analytics feedback summary |  |
| Continuous improvement plan | Policy-doc | /policies/continuous-improvement-plan<br>**v2:** docs/REVIEW_LOG.md — 21-stage review with verdicts |  |

★ = inspection must-comply item. Integrated-stub items and the reasons they are stubbed are listed in `docs/ASSUMPTIONS.md`.
