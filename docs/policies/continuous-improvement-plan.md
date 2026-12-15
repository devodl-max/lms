# Continuous Improvement Plan

| Field | Value |
|---|---|
| Document | Continuous Improvement Plan (UGC checklist section W) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Centre for Internal Quality Assurance (CIQA), Sri Sri University |
| Owner | Quality Assurance Coordinator, CDOE |
| Review cycle | Annual plan; quarterly progress reports |

## 1. Purpose

To convert what the University learns from analytics, student feedback, course reviews, support tickets, examination outcomes and inspections into planned, measurable improvements to programs, content, teaching, support and the Platform itself.

## 2. Improvement cycle

The plan follows a Plan–Do–Check–Act cycle aligned to the semester:

| Phase | Timing | Activity |
|---|---|---|
| Check | Within 30 days of each result declaration | Collect inputs (section 3); compute the quality scorecard per subject; identify gaps against targets |
| Act | Next 30 days | Prioritise gaps; agree actions with owners and dates; register them in the improvement log |
| Plan | Before the next semester starts | Update content versions, question banks, timetables, support rosters and training calendar |
| Do | During the semester | Deliver; monitor leading indicators fortnightly |

## 3. Inputs

| Input | Source | Frequency |
|---|---|---|
| Learner analytics (completion, watch time, quiz pass rates, inactivity, dropout-risk scores) | `/faculty/analytics`, `/admin/reports` | Fortnightly |
| Student feedback (end-of-subject, end-of-semester, per-content-item) | `feedback_forms`, `content_feedback` | Each semester / continuous |
| Course review scorecards | `course_reviews` | Each semester |
| Examination outcomes and item analysis | `results`, `evaluations`, question-bank statistics | Each exam window |
| Support tickets by category and root cause | `support_tickets` | Monthly |
| Mentor interaction logs and escalations | `mentor_interactions` | Monthly |
| Platform health: uptime, incident reports, load tests | `/status`, DR log, load-test report | Monthly / per test |
| Faculty engagement indicators | Faculty engagement report | Monthly |
| External inputs: UGC communications, inspection observations, industry and alumni feedback | Program Advisory Committee | Each semester |

## 4. Improvement priorities for 2026–27

| # | Area | Gap or opportunity | Action | Measure of success | Owner | Due |
|---|---|---|---|---|---|---|
| 1 | Content | Some Semester 1 videos exceed 20 minutes | Re-cut long videos into sequenced parts; add index timestamps | 100 percent of videos ≤ 20 min; median watch ≥ 80 percent | Media Production Lead | Dec 2026 |
| 2 | Assessment | Quiz items with facility index below 0.2 or above 0.9 | Item analysis after each exam; revise or retire items; add distractor-quality guidance to training | ≤ 5 percent of items outside range | Controller of Examinations | Apr 2027 |
| 3 | Engagement | Forum response time varies by subject | Faculty forum SLA shown on dashboard; weekly digest of unanswered threads | ≥ 90 percent threads answered within 48 h | Program Coordinators | Feb 2027 |
| 4 | Retention | Inactive students not contacted consistently | Dropout-risk job output pushed to mentors weekly; interaction logging made mandatory for red flags | Every red-flag student contacted within 7 days; semester dropout ≤ 8 percent | Mentor Coordinator | Jan 2027 |
| 5 | Support | Sign-in and OTP issues are the largest ticket category | Add guided troubleshooting to the Help page; SMS fallback provider | Sign-in tickets reduced by 40 percent | Helpdesk Lead | Dec 2026 |
| 6 | Exams | First proctored exam cycle for the July 2026 batch | Mock proctored exam for all students two weeks before term-end; exam-day support room | ≥ 95 percent of students complete the mock; P1 tickets on exam day ≤ 1 percent of attempts | Controller of Examinations | Nov 2026 |
| 7 | Accessibility | Caption accuracy inconsistent | Caption correction step in the SOP enforced by media QC | ≥ 95 percent caption accuracy on sampled videos | Media Production Lead | Mar 2027 |
| 8 | Platform | Validated capacity 2,000 users vs design 5,000 | Load test to 5,000 VUs on staging; apply indexing and caching actions | Signed-off test report at 5,000 VUs within thresholds | Platform Administrator | Mar 2027 |
| 9 | Faculty development | CPD hours not yet tracked centrally | CPD log in faculty profile; quarterly reminder | 100 percent of faculty log ≥ 12 hours | Deputy Director, Academics | Jun 2027 |
| 10 | Student voice | Feedback response rate unknown for first cycle | Feedback forms gated before result viewing with opt-out; mentor nudges | Response rate ≥ 50 percent | QA Coordinator | Dec 2026 |

## 5. Improvement log

Every action from a course review, committee, audit, incident or this plan is entered in the improvement log maintained by the QA Coordinator with: ID, source, description, owner, due date, status, evidence link. The log is reviewed at the monthly CDOE Management Committee and summarised for CIQA twice a year. Items overdue by more than 30 days are escalated to the Director, CDOE.

## 6. Communication of improvements

- Students: "What's new" announcement at the start of each semester listing changes made from their feedback (closing the loop).
- Faculty: changes to SOPs and training content communicated through the faculty announcement channel and refresher workshops.
- Governance: quarterly progress report to the CDOE Management Committee; annual report to CIQA and the Academic Council.

## 7. Measures of overall success (academic year targets)

| Measure | Baseline (first cycle) | Target 2026–27 |
|---|---|---|
| Average course-review score | To be established | ≥ 26 / 32 |
| Average end-of-subject feedback | To be established | ≥ 3.8 / 5 |
| Semester completion rate | To be established | ≥ 90 percent |
| Term-end pass rate | To be established | ≥ 75 percent |
| Monthly uptime | 99.5 percent SLA | ≥ 99.7 percent |
| Support tickets resolved within SLA | To be established | ≥ 95 percent |

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial plan |
