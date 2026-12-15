# Periodic Course Review Mechanism

| Field | Value |
|---|---|
| Document | Periodic Review Mechanism (UGC checklist section W) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Centre for Internal Quality Assurance (CIQA), Sri Sri University |
| Owner | Quality Assurance Coordinator, CDOE |
| Platform record | `course_reviews` table; review workflow in `/admin/reports` → "Course reviews" |

## 1. Purpose

To ensure every subject offered online is reviewed on a fixed calendar against the *Course Quality Framework*, that findings lead to dated actions, and that evidence of each review is available for inspection.

## 2. Types of review

| Review | When | Reviewer | Scope |
|---|---|---|---|
| Pre-launch review | Before a subject is assigned to its first batch, and whenever more than 30 percent of content changes | Instructional Design Lead + one peer faculty | Full checklist (section 4) |
| Mid-semester check | Week 6–7 of each semester | Program Coordinator | Indicators Q5, Q6, Q8; faculty engagement; at-risk students |
| End-of-semester review | Within 30 days of result declaration | Faculty (self-review) + Program Coordinator + QA analyst | Full checklist with analytics and feedback |
| Annual program review | Each July | Board of Studies with Program Advisory Committee | All subjects of the program; curriculum relevance; employability inputs |
| Triennial external review | Every 3 years | External expert nominated by CIQA | Program-level, feeds the CIQA report to UGC |

## 3. Review workflow

```mermaid
flowchart TD
  S[Scheduled by review calendar] --> O[Review opened in /admin/reports: course_reviews row created]
  O --> C[Reviewer completes checklist and scorecard]
  C --> F[Faculty responds to findings within 10 days]
  F --> A[Actions agreed: owner, due date]
  A --> V[QA analyst verifies actions closed]
  V --> R[Review signed off by Program Coordinator]
  R --> X[Summary to CIQA; evidence filed in /admin/compliance section W]
```

1. The QA Coordinator opens reviews according to the calendar; each creates a `course_reviews` record with the subject, batch, reviewer, due date and status `open`.
2. The reviewer completes the checklist (section 4) and records a score per standard (0 = not met, 1 = partly, 2 = fully). The Platform attaches the current indicator values automatically.
3. Findings are sent to the faculty, who respond with either an action and date or a justification.
4. Actions are tracked to closure; the QA analyst verifies evidence (for example, a new content version or revised quiz).
5. The Program Coordinator signs off; status becomes `closed`. Overdue reviews or actions appear in red on the Reports page and in the monthly CDOE Management Committee pack.

## 4. Review checklist

| # | Item | Standard | Score 0/1/2 | Evidence / remarks |
|---|---|---|---|---|
| 1 | Subject overview, outcomes, assessment scheme and faculty introduction present | Q1 | | |
| 2 | Module outcomes measurable and aligned to program outcomes | Q2 | | |
| 3 | All chapters have all four quadrants populated | Q3 | | |
| 4 | Video naming follows `Unit-Topic-Sequence`; index timestamps present; length ≤ 20 min | Q3 | | |
| 5 | Backup video URL populated for every video; fallback events reviewed | Q3 | | |
| 6 | Content versions reflect corrections raised in forums or feedback | Q3 | | |
| 7 | Each chapter quiz has ≥ 10 questions; difficulty mix; item analysis reviewed (discrimination, facility) | Q4 | | |
| 8 | Assignments have rubrics, deadlines, resubmission rule and Turnitin where required | Q4 | | |
| 9 | Question bank covers all chapters with enough items for randomised sets | Q4 | | |
| 10 | Live sessions held as scheduled; recordings attached; attendance synced | Q5 | | |
| 11 | Faculty forum response within 48 hours in ≥ 90 percent of threads | Q5 | | |
| 12 | Embedded video checkpoints and at least one group or peer activity per module | Q5 | | |
| 13 | Mentor contact logged for every inactive or at-risk student | Q6 | | |
| 14 | Captions, contrast, PDF size and mobile rendering verified | Q7 | | |
| 15 | End-of-subject feedback collected (response rate, score) and discussed with faculty | Q8 | | |
| 16 | Previous review actions closed | Q8 | | |

Scoring: ≥ 28 of 32 = Good; 22–27 = Satisfactory with actions; below 22 = Remediation plan required (see *Course Quality Framework* section 6).

## 5. Review calendar (academic year 2026–27)

| Month | Activity | Owner |
|---|---|---|
| June 2026 | Pre-launch reviews for July 2026 intake Semester 1 subjects | ID Lead |
| August 2026 | Mid-semester checks (Semester 1, July batch) | Program Coordinators |
| October 2026 | Pre-launch reviews for January 2027 intake; faculty self-review forms issued | ID Lead, QA |
| December 2026 | End-of-semester reviews after Semester 1 results | Faculty, Coordinators, QA |
| February 2027 | Mid-semester checks (Semester 2, July batch; Semester 1, January batch) | Program Coordinators |
| April 2027 | Item analysis and question-bank review after term-end exams | Controller of Examinations |
| June 2027 | End-of-semester reviews; annual quality report drafted | QA Coordinator |
| July 2027 | Annual program reviews by Boards of Studies; CIQA meeting | Boards of Studies, CIQA |

## 6. Student feedback instruments

| Form | Trigger | Questions | Use |
|---|---|---|---|
| End-of-subject feedback | Last chapter published and ≥ 70 percent of semester elapsed | 12 Likert items on content, video quality, faculty responsiveness, assessment fairness, platform usability; 2 open questions | Faculty analytics dashboard; review item 15 |
| End-of-semester feedback | Results published | 10 items on program coherence, mentoring, support, exam experience | Program Advisory Committee, CIQA |
| Content item feedback | Always available (like/dislike, rating, comment on each item) | Continuous | Faculty content manager; triggers version update |

## 7. Records

Each closed review, its checklist, scorecard, faculty response and action evidence are exported as a PDF and uploaded to `/admin/compliance` under section W. The QA Coordinator keeps a register of all reviews by subject, batch and date.

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial mechanism |
