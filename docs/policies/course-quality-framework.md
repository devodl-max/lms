# Course Quality Framework

| Field | Value |
|---|---|
| Document | Course Quality Framework (UGC checklist section W) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Centre for Internal Quality Assurance (CIQA) and the Academic Council, Sri Sri University |
| Owner | Quality Assurance Coordinator, CDOE |
| Review cycle | Annual |

## 1. Purpose

The framework defines what a good online course looks like at Sri Sri University, the standards every subject must meet before and after launch, and how quality is measured. It draws on the UGC four-quadrant model, the Quality Matters general standards and the University's own learning-outcome approach.

## 2. Quality standards

Each subject is assessed against eight standards. Standards marked **Essential** must be fully met before the subject is opened to students.

| # | Standard | Essential criteria | Evidence in the Platform |
|---|---|---|---|
| Q1 Course overview and orientation | Clear subject description, outcomes, credit value, assessment scheme, faculty introduction and study-flow diagram visible on the subject page | **Essential** | `subjects` description, `/help` study flow, subject landing page |
| Q2 Learning outcomes | Measurable outcomes at subject and module level; aligned with program outcomes approved by the Board of Studies | **Essential** | `modules.description`, Board of Studies minutes |
| Q3 Content and four quadrants | Every chapter has video, reading, self-assessment and discussion; videos ≤ 20 minutes with index; naming follows `Unit-Topic-Sequence`; backup video host populated; versioned | **Essential** | `content_items`, `content_versions`, publish gate |
| Q4 Assessment and measurement | Quizzes per chapter with ≥ 10 questions; assignments with rubrics; question bank covers all chapters and three difficulty levels; internal weightage per approved scheme; term-end paper rules reviewed | **Essential** | `quizzes`, `question_bank`, `assignments.rubric`, `papers.generation_rules` |
| Q5 Interaction and engagement | At least one live class per week per subject; faculty forum presence within 48 hours; embedded video checkpoints; group or peer activity each module | Essential for live-class frequency | `sessions`, `forum_posts`, `quizzes.is_embedded_in_video`, `groups` |
| Q6 Learner support | Mentor assigned; Help page links; support ticket access; personalised revision recommendations after failed quizzes | **Essential** | `mentor_assignments`, `/help`, `support_tickets` |
| Q7 Accessibility and usability | Captions; WCAG AA contrast; keyboard navigation; works on Android/iOS/desktop; low-bandwidth mode; PDFs under 5 MB | **Essential** | Media QC checklist; low-bandwidth toggle |
| Q8 Analytics and improvement | Faculty reviews analytics fortnightly; feedback collected end-of-subject; improvement actions recorded | Essential for feedback collection | `/faculty/analytics`, `feedback_forms`, `course_reviews` |

## 3. Quality indicators and targets

| Indicator | Source | Target |
|---|---|---|
| Chapter completion rate (students who finish all chapters) | `content_progress` | ≥ 75 percent per subject |
| Median video watch percentage | Player events | ≥ 80 percent |
| Quiz first-attempt pass rate | `quiz_attempts` | 60–85 percent (too high or too low triggers item review) |
| Assignment on-time submission | `submissions` | ≥ 80 percent |
| Live-class attendance | `attendance` | ≥ 60 percent average |
| Forum threads with faculty response within 48 h | `forum_posts` | ≥ 90 percent |
| Students inactive > 14 days | `activity_logs` | ≤ 10 percent, each contacted by mentor |
| End-of-subject feedback score | `feedback_forms` | ≥ 3.5 / 5; response rate ≥ 50 percent |
| Term-end pass rate | `results` | ≥ 70 percent; variance between sets ≤ 5 percent |
| Re-evaluation requests upheld | Re-evaluation records | ≤ 2 percent of scripts |

The indicators are computed on the Admin Reports page and on the faculty analytics dashboard; the QA Coordinator exports them each semester for the review file.

## 4. Quality lifecycle

```mermaid
flowchart LR
  D[Design: outcomes, storyboard] --> B[Build: content, quizzes, assignments]
  B --> P[Pre-launch review: Q1-Q7 checklist]
  P -->|pass| L[Launch to batch]
  P -->|fail| B
  L --> M[Monitor: indicators, mid-semester check]
  M --> F[Feedback: end-of-subject and end-of-semester forms]
  F --> R[Periodic review: scorecard and actions]
  R --> I[Improve: content version n+1, item revisions]
  I --> D
```

1. **Design and build** follow the *Content Development SOP*.
2. **Pre-launch review** uses the checklist in the *Periodic Review Mechanism*; a subject below the Essential criteria is not assigned to a batch.
3. **Monitor** during delivery through the indicators above, with a mid-semester check by the Program Coordinator.
4. **Feedback** is collected via the end-of-subject form (released when the last chapter is published) and the end-of-semester form (released with results). Responses feed the faculty analytics dashboard.
5. **Review and improve** under the *Periodic Review Mechanism* and the *Continuous Improvement Plan*.

## 5. Roles

| Role | Responsibility |
|---|---|
| Faculty | Meet the standards; respond to review findings; publish revised versions |
| Instructional Design Lead | Pre-launch review of Q1–Q3 and Q7 |
| Controller of Examinations | Review of Q4; item analysis after each exam |
| Program Coordinator | Monitoring, mid-semester check, Q5 and Q6 |
| QA Coordinator | Owns the framework, scorecards, reporting to CIQA |
| CIQA | Approves the framework, reviews annual quality report, recommends to the Academic Council |

## 6. Recognition and remediation

Subjects scoring in the top decile on the scorecard are showcased in the annual CDOE quality report and the faculty receive a commendation. Subjects that fail two Essential criteria after launch enter a remediation plan with a 30-day deadline agreed with the Program Coordinator; persistent failure is escalated to the Deputy Director, Academics.

## 7. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial framework |
