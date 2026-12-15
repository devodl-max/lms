# OL Cell / CDOE Organisation Chart

| Field | Value |
|---|---|
| Document | Online Learning Cell (CDOE) Organisation Chart (UGC checklist section V) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Vice-Chancellor, Sri Sri University |
| Location | Centre for Distance and Online Education, Sri Sri University, Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006 |
| Review cycle | Annual, or on any change of structure |

## 1. Purpose

The Centre for Distance and Online Education (CDOE), referred to in UGC documents as the Online Learning (OL) Cell, is the dedicated unit responsible for planning, delivering, supporting and quality-assuring all online and distance programs of Sri Sri University. This document shows its structure, the positions, their responsibilities and the platform roles they hold.

## 2. Organisation chart

```mermaid
flowchart TD
  VC[Vice-Chancellor] --> AC[Academic Council]
  VC --> DIR[Director, CDOE / OL Cell]
  AC -.advises.-> DIR
  DIR --> DD[Deputy Director, Academics]
  DIR --> COE[Controller of Examinations - Online]
  DIR --> ITH[Head of IT Services / Platform Lead]
  DIR --> ADM[Admissions & Student Services Manager]
  DIR --> QA[Quality Assurance Coordinator]
  DD --> PC1[Program Coordinator - OL MBA]
  DD --> PC2[Program Coordinator - OL MCA]
  DD --> PC3[Program Coordinator - OL BBA]
  DD --> IDL[Instructional Design Lead]
  DD --> MPL[Media Production Lead]
  PC1 --> FAC[Course Faculty]
  PC2 --> FAC
  PC3 --> FAC
  DD --> MEN[Mentor Coordinator]
  MEN --> MENT[Mentors - max 250 learners each]
  COE --> EVL[Evaluators]
  COE --> PRO[Proctoring Coordinator & Proctors]
  ITH --> PA[Platform Administrator / Super Admin]
  ITH --> HD[Helpdesk - Tier 1 and Tier 2]
  ITH --> DPO[Data Protection Officer]
  ADM --> ADMT[Admissions Officers]
  ADM --> FEE[Fee & Accounts Executive]
  QA --> FB[Feedback & Review Analysts]
```

## 3. Positions and responsibilities

| Position | Reports to | Key responsibilities | Platform role |
|---|---|---|---|
| Director, CDOE | Vice-Chancellor | Overall leadership; UGC compliance; approves policies; chairs the CDOE Management Committee | Super Admin (read), approver of compliance documents |
| Deputy Director, Academics | Director | Curriculum, faculty allocation, academic calendar, content readiness, faculty training | Admin |
| Controller of Examinations (Online) | Director | Exam schedules, question-paper security, proctoring configuration, evaluation, moderation, results, re-evaluation, legal holds on exam data | Admin (exams) |
| Head of IT Services / Platform Lead | Director | Hosting, security, backups, SLA, integrations, vendor management, load testing | Super Admin |
| Admissions & Student Services Manager | Director | Application verification, shortlisting, fees, refunds, enrolment, student grievances | Admin (admissions, fees) |
| Quality Assurance Coordinator | Director | Course Quality Framework, periodic reviews, feedback analysis, continuous improvement plan, inspection readiness | Admin (reports, compliance) |
| Program Coordinators (one per program) | Deputy Director | Subject-faculty mapping per batch, timetable, content publication tracking, student academic queries | Admin (program scope) + Faculty |
| Instructional Design Lead | Deputy Director | Storyboard review, MOOC design workshops, Help page content, accessibility | Admin (content) |
| Media Production Lead | Deputy Director | Studio, recording, captions, video hosting and backup host operations | Faculty (content) |
| Course Faculty | Program Coordinator | Content, quizzes, assignments, live classes, forums, evaluation, analytics review | Faculty |
| Mentor Coordinator | Deputy Director | Mentor assignment within the 250 cap, mentor training, escalations | Admin (mentors) |
| Mentors | Mentor Coordinator | Learner support, interaction logs, at-risk follow-up, group sessions | Mentor |
| Evaluators | Controller of Examinations | Anonymised script evaluation, marks entry | Evaluator |
| Proctoring Coordinator and Proctors | Controller of Examinations | Live exam monitoring, incident reports, vendor liaison | Proctor |
| Platform Administrator | Head of IT Services | Day-to-day administration, deployments, jobs, backups, audit log review | Super Admin |
| Helpdesk (Tier 1, Tier 2) | Head of IT Services | Support tickets, user onboarding, device/browser issues | Admin (support) |
| Data Protection Officer | Head of IT Services (functional reporting to Registrar) | Privacy policy, consent, retention, data requests, breach handling | Admin (compliance) |
| Admissions Officers | Admissions Manager | Document verification, applicant communication | Admin (admissions) |
| Fee & Accounts Executive | Admissions Manager | Invoices, reconciliation with Razorpay, refunds, fee reports | Admin (fees) |
| Feedback & Review Analysts | QA Coordinator | Feedback forms, course review checklists, improvement tracking | Admin (reports) |

## 4. Staffing norms

| Function | Norm |
|---|---|
| Mentors | 1 per 250 learners (system-enforced cap, `platform_settings.mentor_cap`) |
| Program Coordinator | 1 per program; may cover two programs under 500 students |
| Helpdesk | 1 Tier-1 agent per 1,500 students; minimum 2; extended hours during exams |
| Evaluators | Allocated per paper by the Controller of Examinations; maximum 100 scripts per evaluator per paper |
| Proctors | 1 live proctor per 50 concurrent flagged attempts (AI proctoring handles the rest) |

## 5. Committees

The Director chairs the **CDOE Management Committee** (monthly: Deputy Director, CoE, IT Head, Admissions Manager, QA Coordinator). Academic matters are escalated to the bodies described in *Academic Governance*. Grievances follow the University's grievance redressal mechanism with a CDOE representative.

## 6. Contact

CDOE Office, Sri Sri University, Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006. Email: `cdoe@srisriuniversity.edu.in`. Helpdesk: `odl-support@srisriuniversity.edu.in`.

## 7. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial chart |
