# Student Data-Use Consent Text

| Field | Value |
|---|---|
| Document | Student Consent Text (UGC checklist section E) |
| Consent version | **v1.0** (stored as `applications.privacy_version = "1.0"`) |
| Effective date | 1 October 2026 |
| Approved by | Registrar, Sri Sri University |
| Shown at | Step 5 "Declaration & Consent" of `/apply/[programCode]`, and again before every proctored examination (section 3 only) |

## 1. Purpose of this document

This document is the exact wording presented to every applicant on the online application form. The applicant must tick each checkbox individually; the form cannot be submitted until all mandatory boxes are ticked. The version number, the timestamp and the IP address of acceptance are stored with the application and carried over to the enrolment record. When the wording changes, the version number is incremented and existing students are asked to re-accept at their next login.

## 2. Consent text displayed to the applicant (v1.0)

> **Declaration and consent — Sri Sri University Online & Distance Learning**
>
> I, the applicant, declare that the information and documents I have provided are true and complete. I understand that any false statement may lead to cancellation of my admission or degree.
>
> By ticking the boxes below I give my free, specific and informed consent to Sri Sri University (Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006) to collect and use my personal data as follows:
>
> **[ ] Admission and academic records (mandatory)**
> - to verify my identity, eligibility and uploaded documents (photograph, signature, ID proof, marksheets, category certificate);
> - to create my student record and enrolment ID, and to maintain my academic history, attendance, marks, grades and certificates for the life of the University's records;
> - to report aggregated and, where required by law, individual data to the University Grants Commission and other statutory bodies.
>
> **[ ] Identity verification (mandatory)**
> - to verify my Aadhaar through DigiLocker or a licensed KYC provider. I understand that only a verification token and a "verified" flag are stored; my Aadhaar number itself is never stored by the University.
>
> **[ ] Learning and communication (mandatory)**
> - to provide me with course content, live classes on Microsoft Teams, forums, chat, mentoring and personalised learning recommendations based on my progress;
> - to create a University Google Workspace account (`@srisriuniversity.edu.in`) in my name for sign-in and communication;
> - to send me academic notices, reminders and support messages by dashboard, email, SMS and web push to the contact details I have provided.
>
> **[ ] Examinations and proctoring (mandatory)**
> - to record my identity check (photo capture, face-match), webcam video, microphone audio, screen activity, gaze/eye-movement indicators, IP address and device information during online proctored examinations, using an AI-based proctoring service engaged by the University;
> - to retain examination answers, scratchpad data and proctoring recordings for **at least five years** from the examination date, as required by UGC regulations, and to use them for malpractice inquiries and re-evaluation.
>
> **[ ] Plagiarism checking (mandatory)**
> - to submit my assignments to Turnitin for similarity checking and to allow my faculty to view the similarity report. My submissions may be retained in the Turnitin repository for comparison with future submissions.
>
> **[ ] Fees (mandatory)**
> - to process my fee payments and refunds through Razorpay, and to share my name, email, mobile number and invoice reference with the payment gateway for this purpose. Card and bank details are entered directly with the gateway and are not stored by the University.
>
> **[ ] Analytics and quality improvement (mandatory)**
> - to analyse my content consumption, quiz performance, forum activity and login frequency to identify where I may need support (for example, dropout-risk alerts shared with my mentor) and to improve course quality.
>
> **[ ] Social sharing (optional, off by default)**
> - to let me share my achievements and certificates on social media when I choose to. Nothing is shared unless I initiate it.
>
> I have read the University's **Privacy Policy** (`/privacy`) and **Data Retention Policy**, and I understand that I may access or download my data, correct it, or raise a grievance with the Data Protection Officer at `dpo@srisriuniversity.edu.in`. I understand that withdrawing mandatory consent will mean the University cannot continue my enrolment.
>
> Accepted on: {{timestamp}} · Consent version: 1.0 · Application tracking ID: {{tracking_id}}

## 3. Pre-examination re-confirmation (shown at `/student/exams/[id]/start`)

> Before you begin, confirm that you consent to webcam, microphone, screen and gaze monitoring for this examination, to identity verification by photo and face-match, and to the retention of these recordings for at least five years (consent v1.0, section "Examinations and proctoring"). [ ] I confirm.

## 4. Record-keeping

| Field | Where stored |
|---|---|
| Version accepted | `applications.privacy_version` |
| Timestamp | `applications.consent_accepted_at` |
| Acceptance event with IP and user agent | `activity_logs` (`application.consent_accepted`) |
| Pre-exam reconfirmation | `exam_attempts.device_info.consent_version` and `activity_logs` (`exam.consent_confirmed`) |

## 5. Guardian consent

Where the applicant's date of birth shows they are under 18, the form requires the guardian's name, relationship and mobile number, and the OTP for the declaration step is sent to the guardian's number.

## 6. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial text approved for the July 2026 and January 2027 intakes |
