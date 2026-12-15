# Technical Support Structure

| Field | Value |
|---|---|
| Document | Technical Support Structure (UGC checklist section V) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Head of IT Services and Director, CDOE, Sri Sri University |
| Support module | `/student/support` (students), `/admin/support` (helpdesk queue), table `support_tickets` |
| Review cycle | Annual |

## 1. Purpose

To define how students, faculty, mentors and staff obtain technical and academic-process help, who provides it, within what time, and how issues are escalated and tracked.

## 2. Support channels

| Channel | Who | Hours | Use for |
|---|---|---|---|
| Support ticket module (`/student/support`, "Support" in every workspace sidebar) | All users | 24×7 submission; responses per SLA below | Any issue; preferred channel because it records history and attaches screenshots |
| Helpdesk email `odl-support@srisriuniversity.edu.in` | All users | Converted to tickets automatically | Users who cannot sign in |
| Helpdesk phone +91-671-XXXXXXX (CDOE Helpdesk) | Students and faculty | Mon–Sat 09:00–18:00 IST; 08:00–21:00 IST on exam days | Urgent issues, especially during live exams |
| WhatsApp broadcast / SMS | Students | Outbound only | Outage and exam-day notices |
| Help page `/help` and Site Map `/sitemap` | All users | Always | Self-service: navigation, learning flow, assessment rules, FAQs |
| Status page `/status` | Public | Always | Current platform health and incidents |
| Mentor | Students | Per mentor availability | Academic and motivational issues; mentors raise tickets on behalf of learners |

## 3. Support tiers

| Tier | Staff | Scope | Examples |
|---|---|---|---|
| Tier 0 — Self-service | Help articles, FAQs, study-flow diagram, in-app empty-state guidance | Common questions | How chapters unlock; how to join a live class; low-bandwidth mode |
| Tier 1 — Helpdesk | 2–4 helpdesk agents (OL Cell) | First response, account issues, guidance, known-issue workarounds | Password/MFA reset for staff, Google sign-in trouble, OTP not received, video not playing, hall ticket download |
| Tier 2 — Platform Administration | Platform Administrator, Admissions/Exam/Fee executives as relevant | Data corrections, configuration, integration failures, exam-day incidents | Payment captured but invoice unpaid (webhook replay), Teams link missing, exam attempt resume beyond grace, mentor reassignment |
| Tier 3 — Engineering and vendors | Head of IT Services, development partner, Supabase/Vercel/Bunny/proctoring/Razorpay support | Defects, outages, security incidents | Platform error, degraded database, proctoring SDK failure |

## 4. Ticket workflow

1. **Create**: user selects a category (Sign-in, Content/Video, Live class, Assignment/Quiz, Exam, Fees, Certificate, Profile/Data, Other), priority is suggested by category, attachments and device info are captured automatically.
2. **Triage** (Tier 1): acknowledge, classify, link to a known issue if any, resolve or escalate. Every action writes to `activity_logs`.
3. **Escalate** (Tier 2/3): assignee changes; the requester sees status updates in `/me/notifications`.
4. **Resolve**: resolution note is mandatory; the requester receives a notification and can reopen within 7 days.
5. **Close**: automatically 7 days after resolution; a one-question satisfaction rating is requested.
6. **Report**: `/admin/support` shows open tickets by category, age and SLA breach; weekly summary to the Head of IT Services; monthly summary to the CDOE Management Committee.

## 5. Response and resolution targets

| Priority | Definition | First response | Resolution target | Hours |
|---|---|---|---|---|
| P1 — Exam-blocking | Student cannot start, resume or submit an exam; proctoring failure; outage | 15 minutes | 1 hour or exam rescheduled under the exam SOP | 24×7 during exam windows |
| P2 — Learning-blocking | Cannot sign in, cannot access content or live class, payment failure | 2 working hours | 1 working day | Mon–Sat 09:00–18:00 |
| P3 — Degraded | Feature works with a workaround, slow performance, wrong data display | 1 working day | 3 working days | Working hours |
| P4 — Request | Information, profile change, feature suggestion | 2 working days | 10 working days | Working hours |

Targets are enforced by the ticket module with colour-coded ageing and escalation emails when 80 percent of the window has elapsed.

## 6. Exam-day support arrangement

- A dedicated exam support room is staffed from 1 hour before the first exam until 1 hour after the last.
- The proctoring coordinator, one Tier-2 administrator and two Tier-1 agents are on duty; the Controller of Examinations is reachable for decisions.
- Students see an "Exam helpline" banner with the phone number on the pre-exam check page.
- Incidents are logged against the exam attempt so that any decision about extra time or re-examination is evidenced.

## 7. Onboarding support

Every new batch receives an orientation webinar (recording on `/help`), a device and browser checklist, and a first-week "office hours" slot on Teams run by the helpdesk and mentors. Faculty onboarding is covered by the *Faculty Training Policy*.

## 8. Knowledge management

Resolved tickets with general applicability are converted into help articles (`help_articles`) by Tier 1 within a week; the Help page is reviewed quarterly by the Instructional Design Lead and the helpdesk lead.

## 9. Contacts

| Function | Contact |
|---|---|
| Helpdesk (Tier 1) | `odl-support@srisriuniversity.edu.in`, +91-671-XXXXXXX |
| Platform Administrator (Tier 2) | `lms-admin@srisriuniversity.edu.in` |
| Head of IT Services (Tier 3) | `it-services@srisriuniversity.edu.in` |
| Controller of Examinations | `coe-online@srisriuniversity.edu.in` |
| Data Protection Officer | `dpo@srisriuniversity.edu.in` |
| Postal | CDOE, Sri Sri University, Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006 |

## 10. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial structure |
