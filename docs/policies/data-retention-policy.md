# Data Retention Policy

| Field | Value |
|---|---|
| Document | Data Retention Policy (UGC checklist section E) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Registrar, Sri Sri University; recommended by the Director, CDOE and the Data Protection Officer |
| Review cycle | Annual |
| Implemented in | `public.data_retention` table, `retention_until` and `legal_hold` columns, `purge_expired_data()` scheduled job |

## 1. Purpose

This policy defines how long each category of data held on the SSU Online & Distance Learning Platform is retained, the basis for the period, and how data is disposed of when the period expires. It implements the UGC requirement that proctored examination data be retained for a minimum of five years and the data-minimisation principle of the Digital Personal Data Protection Act, 2023.

## 2. Principles

1. Retain data only as long as a documented academic, legal or operational need exists.
2. Examination and proctoring data are never deleted before five years from the examination date, regardless of any other setting.
3. Permanent academic records (results, certificates, enrolment) are retained for the life of the University so that degrees can be verified and re-issued.
4. Deletion is automated, logged and reversible only through backups within the backup window.
5. Any record under legal hold is excluded from deletion until the hold is lifted in writing.

## 3. Retention schedule

| Entity (table) | Retention period | Trigger date | Basis | Disposal |
|---|---|---|---|---|
| `proctoring_sessions` (video, audio, flags) | **5 years minimum** | Exam date | UGC ODL/OL Regulations; malpractice inquiries | Storage object deleted, row anonymised |
| `exam_attempts`, `evaluations`, `papers` | **5 years minimum** | Exam date | Re-evaluation, RTI, court proceedings | Answers purged, marks retained in `results` |
| `exam_registrations`, hall tickets | 5 years | Exam date | Audit | Delete |
| `results`, `semester_results`, `certificates`, `enrolments`, `status_transitions` | Permanent | — | Degree verification, transcripts | Never deleted; may be archived to cold storage |
| `activity_logs` | **3 years** | Log date | Audit trail, security investigation | Delete |
| `applications` (unsuccessful / withdrawn) and `application_documents` | 2 years | Application closing date | Grievance window | Delete documents, anonymise row |
| `applications` (admitted) | Documents kept 5 years after graduation | Graduation | Verification by employers and regulators | Delete documents |
| `profiles` (students) | Life of record; contact details may be updated by alumni | — | Alumni relations, verification | Anonymise on verified erasure request where no statutory need remains |
| `profiles` (staff) | 3 years after separation | Last working day | Audit | Anonymise |
| `invoices`, `payments`, `refunds` | 8 years | Financial year end | Income-tax and audit requirements | Archive then delete |
| `submissions` (assignment files), Turnitin reports | 3 years | Semester end | Re-evaluation, plagiarism appeals | Delete file, retain marks |
| `quiz_attempts`, `content_progress`, `chapter_unlocks` | 3 years after graduation or withdrawal | Status change | Analytics, backlog handling | Delete |
| `attendance`, `sessions` recording links | 3 years | Session date | UGC attendance norms | Delete |
| `chat_messages`, `session_chat` | 2 years | Message date | Dispute resolution | Delete |
| `forum_threads`, `forum_posts`, `journals`, `wikis`, `wiki_revisions` | Life of the batch + 2 years | Batch end date | Learning resource for later batches, grievance | Anonymise author, retain content |
| `notifications` / `otp_codes` / `push_subscriptions` | 90 days / 15 minutes / until unsubscribed | Creation | Operational | Delete |
| `support_tickets` | 3 years | Closure | Service quality review | Delete |
| `feedback_forms`, `course_reviews` | 5 years | Submission | Quality-assurance evidence for inspections | Anonymise respondent |
| `compliance_documents` | Permanent (all versions) | — | Inspection evidence | Never deleted |
| Database backups | 30 days (PITR 7 days) | Backup date | Disaster recovery | Automatic expiry |

Periods are stored in `public.data_retention (entity, retain_years, note)` and can be lengthened by the Super Admin from **Admin → Settings → Retention**. The application refuses any value below five years for `proctoring_sessions` and `exam_attempts`.

## 4. Legal hold

When a record is relevant to a grievance, inquiry, RTI request, court case or regulatory inspection, the Registrar or Controller of Examinations may place it under legal hold. The `legal_hold` flag is set on `proctoring_sessions` (and by extension the linked `exam_attempts`), the reason is recorded in `activity_logs`, and the purge job skips the record until the flag is cleared by the same authority. Legal holds are reviewed every six months.

## 5. Disposal procedure

1. The scheduled job `purge_expired_data()` runs nightly at 02:30 IST.
2. For each entity it selects rows whose `retention_until` (or computed date) is earlier than today and whose `legal_hold` is false.
3. Files in Supabase Storage and in the proctoring vendor's store are deleted first; the database row is then deleted or anonymised as per the table above.
4. The job writes a summary to `activity_logs` (`retention.purge`) with counts per entity; Admin can review this at `/admin/audit`.
5. Backups containing deleted data expire naturally within 30 days.

## 6. Student requests

Students may request erasure through `/me/profile`. The DPO verifies that no statutory retention applies (for example, exam data within five years cannot be erased) and actions the permitted parts of the request within 30 days, recording the outcome.

## 7. Responsibilities

| Role | Responsibility |
|---|---|
| Data Protection Officer | Owns this policy, reviews holds, handles requests |
| Controller of Examinations | Approves any change to exam-related periods, places exam legal holds |
| Platform Administrator | Monitors the purge job, verifies backups |
| Super Admin | Changes retention settings; every change is logged |

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial policy |
