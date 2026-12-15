# Privacy Policy — SSU Online & Distance Learning Platform

| Field | Value |
|---|---|
| Document | Privacy Policy (UGC checklist section E) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Registrar, Sri Sri University, on recommendation of the Director, Centre for Distance and Online Education (CDOE) |
| Review cycle | Annual, or earlier on change of law or processing activity |
| Published at | `/privacy` on the platform |

## 1. Who we are

Sri Sri University ("SSU", "the University", "we") operates the Online & Distance Learning Platform ("the Platform") from its campus at Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006, India. The Centre for Distance and Online Education (CDOE / OL Cell) is the data fiduciary for all personal data processed on the Platform. The Data Protection Officer can be reached at `dpo@srisriuniversity.edu.in`.

## 2. Scope

This policy applies to applicants, enrolled students, alumni, faculty, mentors, evaluators, proctors, administrative staff and any visitor to the Platform. It covers the web application, the public application form, the certificate verification page and all email, SMS and push notifications sent by the Platform.

## 3. Personal data we collect

| Category | Examples | Source |
|---|---|---|
| Identity | Name, date of birth, gender, category, photograph, signature | Application form |
| Contact | Email, mobile number, postal address | Application form, profile |
| Academic | Prior qualifications and marks, uploaded marksheets, enrolment ID, results, grades, certificates | Application form, examination system |
| Identity verification | Aadhaar verification **token** and a verified flag (the Aadhaar number itself is never stored) | DigiLocker / KYC adapter |
| Financial | Invoice, payment reference, receipt, refund records (no card numbers are stored; these remain with Razorpay) | Payment gateway |
| Learning activity | Content views, watch time, quiz attempts, assignment submissions, forum posts, journal entries, chat messages | Platform use |
| Examination and proctoring | Webcam and screen captures, audio, gaze and face-match flags, device fingerprint, IP address, scratchpad data | Exam engine and proctoring vendor |
| Technical | Login timestamps, IP address, browser/user agent, device fingerprint, push subscription | Automatic |

## 4. Why we process it (purpose and lawful basis)

1. **Admission and enrolment** — to evaluate eligibility, verify documents and create a student record (performance of the education contract; UGC regulatory requirement).
2. **Delivery of teaching** — to provide content, live classes, forums, mentoring and personalised learning paths.
3. **Assessment and certification** — to conduct quizzes, assignments and proctored examinations, prevent malpractice, declare results and issue verifiable certificates.
4. **Fees and refunds** — to raise invoices, record payments and process refunds.
5. **Statutory reporting** — to prepare returns for UGC, AISHE, NIRF and other regulators.
6. **Safety, security and audit** — to maintain activity logs, detect misuse and meet audit obligations.
7. **Communication** — to send academic notices, reminders and support responses by dashboard, email, SMS and push.

We do not sell personal data and we do not use it for third-party advertising.

## 5. Consent

Applicants provide explicit consent on the application form against a versioned consent text (see *Student Consent Text v1.0*). The accepted version and timestamp are stored on the application record (`applications.consent_accepted_at`, `applications.privacy_version`). Consent to proctoring is re-confirmed at the start of every proctored examination.

## 6. Sharing with processors and partners

| Recipient | Purpose | Location |
|---|---|---|
| Supabase on AWS | Database, authentication, file storage | ap-south-1, Mumbai, India |
| Vercel | Web application hosting and edge delivery | Global edge, serverless origin in Mumbai region |
| Bunny Stream / YouTube (unlisted) | Video streaming (primary / backup) | Global CDN |
| Microsoft 365 (Teams, OneDrive) | Live classes, attendance reports, recordings | Microsoft India data centres |
| Proctoring vendor | AI-based exam monitoring | India (contractual requirement) |
| Turnitin | Plagiarism checking of assignments | Turnitin cloud |
| Razorpay | Fee collection and refunds | India |
| MSG91 / Resend | SMS and email delivery | India / global |
| Google Workspace | Student identity (`@srisriuniversity.edu.in`) | Google India |

All processors are bound by written agreements requiring confidentiality, security controls and deletion on termination. Anonymised, aggregated statistics may be shared with regulators and in research publications.

## 7. Retention

Data is kept only as long as the *Data Retention Policy* requires. Examination and proctoring records are retained for a minimum of five years from the examination date; audit logs for three years; unsuccessful applications for two years. Academic records needed to re-issue certificates are retained permanently.

## 8. Your rights

Students and staff may, through `/me/profile` or by writing to the DPO:

- access and download a copy of their data ("Download my data", implemented by the `export_my_data` function);
- correct inaccurate personal details;
- withdraw consent for optional processing (for example social sharing), without affecting lawful processing already carried out;
- request erasure of data that the University is not required to retain by law or regulation;
- raise a grievance, which will be acknowledged within 3 working days and resolved within 30 days.

## 9. Security

The Platform is served over HTTPS only; data is encrypted at rest and in transit; access is governed by Row-Level Security per role; staff accounts require multi-factor authentication; files are served through short-lived signed URLs; CAPTCHA protects every login and the application form. Security incidents affecting personal data are reported to affected individuals and to the authorities as required under the Digital Personal Data Protection Act, 2023.

## 10. Cookies and local storage

The Platform uses strictly necessary cookies for session management and a small amount of local storage for preferences such as low-bandwidth mode. No advertising or cross-site tracking cookies are used.

## 11. Minors

The Platform is intended for adult learners. Where an applicant is under 18, a parent or guardian must accept the consent text on their behalf.

## 12. Changes to this policy

Material changes are announced on the dashboard and by email at least 15 days before taking effect. Earlier versions are archived in the Compliance section of the Admin workspace (`/admin/compliance`).

## 13. Contact

Data Protection Officer, CDOE, Sri Sri University, Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006. Email: `dpo@srisriuniversity.edu.in`. Helpdesk: `odl-support@srisriuniversity.edu.in`.
