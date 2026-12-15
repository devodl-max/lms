# Academic Governance of Online and Distance Programs

| Field | Value |
|---|---|
| Document | Academic Governance (UGC checklist section V) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Academic Council, Sri Sri University; notified by the Registrar |
| Owner | Director, CDOE |
| Review cycle | Annual |

## 1. Purpose

This document describes the bodies that approve, oversee and review the online and distance learning programs of Sri Sri University, their composition, their powers, and how decisions flow into the Platform. It ensures that every program, curriculum, examination and result has a documented approval trail consistent with the UGC (Open and Distance Learning Programmes and Online Programmes) Regulations.

## 2. Governance structure

| Body | Chair | Members | Meets | Role |
|---|---|---|---|---|
| Board of Management | Chancellor's nominee / Vice-Chancellor | As per University statutes | Quarterly | Approves launch of new online programs, fee structure, major budgets |
| Academic Council | Vice-Chancellor | Deans, Heads of Departments, Director CDOE, external academics | Twice a year | Approves curricula, grading schemes, promotion and degree rules, academic calendar, this governance document |
| Centre for Internal Quality Assurance (CIQA) | Vice-Chancellor's nominee | Director CDOE, QA Coordinator, Deans, external expert, student representative | Twice a year | Oversees quality of ODL/OL programs; reviews feedback, periodic review reports and the continuous improvement plan; prepares the annual CIQA report to UGC |
| CDOE Management Committee | Director, CDOE | Deputy Director, Controller of Examinations (Online), Head of IT Services, Admissions Manager, QA Coordinator | Monthly | Operational oversight: admissions, content readiness, SLA, support, compliance documents |
| Board of Studies (per program) | Head of Department | Program Coordinator, 3–5 faculty, 2 external subject experts, 1 industry member | Each semester | Recommends syllabi, subject credits, question-bank standards, textbook and reading lists, changes to subjects |
| Program Advisory Committee | Program Coordinator | Faculty, mentors' representative, alumni representative, industry member | Each semester | Reviews student feedback, employability inputs, improvement actions |
| Examination Board (Online) | Controller of Examinations (Online) | Program Coordinators, 2 senior faculty, external examiner, Deputy Director | Before each exam window and at result declaration | Approves exam schedules, paper-setting panels, proctoring configuration, moderation outcomes, results, promotion and backlog lists, re-evaluation decisions, malpractice actions |
| Malpractice Inquiry Committee | Senior faculty nominated by CoE | 2 faculty, proctoring coordinator | As needed | Investigates proctoring flags and plagiarism cases; recommends penalties |
| Student Grievance Redressal Committee | Registrar's nominee | Director CDOE, student representative, ombudsperson | Monthly and as needed | Resolves grievances about admission, assessment, fees and conduct |

## 3. Approval workflows and their trace in the Platform

| Decision | Approving body | Platform record |
|---|---|---|
| New program, intake and fee structure | Academic Council and Board of Management | `programs` row created by Admin after approval; minutes uploaded to `/admin/compliance` (section V) |
| Curriculum (subjects, credits, modules) | Board of Studies → Academic Council | Curriculum builder in `/admin/programs`; `clone_curriculum` used for later batches; change log in `activity_logs` |
| Academic calendar and exam windows | CDOE Management Committee → Academic Council | `batches`, `batch_semesters`, `academic_calendar` |
| Content publication | Faculty + peer review under the Content Development SOP | `content_items.published_at`, `content_versions` |
| Internal assessment weightage, grading scheme, promotion and degree rules | Academic Council | `programs.internal_weightage`, `grading_scheme`, `promotion_rules`, `degree_rules` (JSON) |
| Exam schedule, papers, proctoring settings | Examination Board | `exam_schedules`, `exams`, `papers` (locked), `exams.proctoring_config` |
| Evaluator allocation and moderation | Controller of Examinations | `evaluations` with `moderated_by` |
| Result declaration | Examination Board | `process_results` run, `semester_results.published_at` |
| Promotion, backlog, degree eligibility | Examination Board (automatic rules; overrides with reason) | `run_promotion`, `check_degree_eligibility`, `status_transitions` with actor and reason |
| Certificates | Controller of Examinations and Registrar | `certificates` with hash and QR token; public `/verify/[token]` |
| Re-evaluation | Examination Board | Re-evaluation request record and revised `evaluations` |
| Refunds | Admissions Manager (≤ fee instalment) / Director (above) | `refunds` with approver |
| Policy documents | As stated on each document | `compliance_documents` with version, approver, effective date |

Every change to a governed record writes to `activity_logs` with the actor's identity, timestamp and IP, which provides the audit trail for inspection.

## 4. Examination governance

1. Question papers are generated from the question bank by rules set by the paper-setting panel and locked by the faculty; the Controller of Examinations controls the number of sets and the release time.
2. Proctoring configuration (AI monitoring, eye-tracking, face match, tab-switch limit, audio) is set per exam and approved by the Examination Board.
3. Subjective scripts are anonymised before evaluation; moderation samples at least 10 percent of scripts per paper.
4. Results are declared only after the Examination Board signs the result sheet; the sign-off record is attached to the exam schedule in the Platform.
5. Re-evaluation requests are accepted within 15 days of declaration on payment of the prescribed fee and are decided within 30 days.

## 5. Student participation

A student representative from each program sits on the Program Advisory Committee and CIQA. End-of-subject and end-of-semester feedback forms (`feedback_forms`) are mandatory inputs to the Board of Studies and the Program Advisory Committee.

## 6. Records and inspection readiness

Minutes, agendas and approval letters are uploaded to the Compliance section under section V within 15 days of each meeting. The QA Coordinator maintains a governance calendar and confirms before each inspection that all bodies have met as scheduled.

## 7. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial document |
