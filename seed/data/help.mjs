// Help centre articles. body_md is the fallback; at seed time docs/USER_GUIDES/<slug>.md (whole file) or the
// `source` role guide (whole file, or one "## section" of it) is used when present.
export const HELP_ARTICLES = [
  {
    slug: 'getting-started', source: { file: 'student.md', section: 'Getting started' }, audience: 'all', title: 'Getting started', order: 1,
    body_md: `# Getting started

Welcome to Sri Sri University Online. This page gets you from your first sign-in to your first class in five minutes.

1. **Sign in.** Students use their \`@srisriuniversity.edu.in\` Google account (or the demo password on the Staff tab). Staff sign in with email, password and an authenticator code.
2. **Complete your profile.** Add a photo, mobile number and address under *My account*. Switch on *Low bandwidth mode* if your connection is slow.
3. **Check your dashboard.** It shows today's live class, pending quizzes and assignments, fee dues and messages from your mentor.
4. **Install the app.** On a phone, choose *Add to home screen* from the browser menu to install the PWA.

If anything is unclear, open a support ticket from the *Help* menu or ask your mentor.`,
  },
  {
    slug: 'navigation', source: { file: 'student.md', section: 'Navigation' }, audience: 'all', title: 'Finding your way around', order: 2,
    body_md: `# Finding your way around

- **Left sidebar** – the main areas of your workspace (Dashboard, Learn, Live classes, Assessments, Exams, Fees, Community, Help).
- **Top bar** – notifications bell, search and the account menu.
- **Breadcrumbs** – every inner page shows where you are; click any crumb to go back up.
- **Keyboard** – press \`/\` to focus search, \`?\` to open this help centre, \`Esc\` to close dialogs.

The whole site works on a phone. Rotate to landscape for videos and for the exam screen.`,
  },
  {
    slug: 'learning-flow', source: { file: 'student.md', section: 'Learning flow' }, audience: 'student', title: 'How learning works', order: 3,
    body_md: `# How learning works

Every subject is organised as **Modules → Chapters → Content**. A chapter contains a video lecture, a PDF reading and a text reading, followed by a short quiz.

- Watch the **video**; the index on the right lets you jump to sections. Some videos pause for an in-video quiz.
- Read the **PDF / reading** and keep notes in your **journal** (shared with faculty by default).
- Attempt the **chapter quiz**. You have 3 attempts; 40% unlocks the next chapter. Faculty can unlock a chapter manually if you are stuck.
- Join the **live class** (Mon–Sat, 18:00–19:00 IST) from the dashboard; recordings appear within 24 hours.
- Use the **forum** for doubts; faculty-pinned answers are highlighted.

Your mentor sees your progress and will reach out if you fall behind.`,
  },
  {
    slug: 'assessment-rules', source: { file: 'student.md', section: 'Assessment rules' }, audience: 'student', title: 'Assessment rules', order: 4,
    body_md: `# Assessment rules

Internal assessment (30% of each subject) is built from:

| Component | Weight |
|---|---|
| Chapter quizzes | 30% |
| Assignments | 40% |
| Forum participation | 10% |
| Live-class attendance | 20% |

Term-end exam is the remaining 70%. Pass mark is 40% overall.

**Assignments** are checked for similarity; a similarity score above 35% is reviewed by faculty. One resubmission is allowed within 3 days with a 10% late penalty.

**Promotion**: up to 2 backlogs allowed with no fee dues. Backlogs are cleared in the supplementary exam of the next cycle.`,
  },
  {
    slug: 'exams-and-proctoring', audience: 'student', title: 'Exams and proctoring', order: 5,
    body_md: `# Exams and proctoring

1. **Register** for the term-end exam during the registration window (Exams → Register). A hall ticket PDF is generated instantly.
2. **System check** – a day before, run the system check: camera, microphone, screen share and bandwidth.
3. **Identity check** – on exam day, show your photo ID to the camera; your face is matched to your profile photo.
4. **During the exam** – stay in the exam tab. Switching tabs more than 3 times, leaving the camera frame or additional voices are flagged to the proctor. A 10-minute grace period applies for connectivity drops; answers are auto-saved every 30 seconds.
5. **After** – the paper is auto-submitted at the end time. Objective questions are auto-graded; descriptive answers are evaluated and moderated before results are published.

Proctoring recordings are retained for 5 years as required by UGC and never shared outside the examination cell.`,
  },
  {
    slug: 'fees-and-refunds', audience: 'student', title: 'Fees and refunds', order: 6,
    body_md: `# Fees and refunds

Fees are collected per semester instalment. Invoices appear under **Fees** with due dates; pay online (UPI, card, net banking). A receipt PDF is issued immediately and the ERP is updated.

- **Overdue** invoices block exam registration and promotion until cleared.
- **Refunds** follow the UGC refund policy: request from the paid invoice, give a reason, and track the status (requested → approved → processed). Processed refunds reach the original payment method in 7–10 working days.
- **Scholarships / fee concessions** are applied as credit notes by the OL cell.`,
  },
  {
    slug: 'certificates', audience: 'student', title: 'Marksheets and certificates', order: 7,
    body_md: `# Marksheets and certificates

After results are published, download your **semester marksheet** from Results. On completing all semesters with no dues, the OL cell issues a **provisional certificate** and later the **degree certificate**.

Every document carries a QR code and a SHA-256 hash. Anyone can verify a document at \`/verify/<token>\` without logging in. Documents are also pushed to DigiLocker where configured.

Alumni keep access to their documents and the community after graduation.`,
  },
  {
    slug: 'faculty-quick-start', source: { file: 'faculty.md' }, audience: 'faculty', title: 'Faculty quick start', order: 8,
    body_md: `# Faculty quick start

- **Curriculum** – add modules and chapters; upload content named \`U<unit>-<Topic>-<seq>\` (e.g. \`U1-Introduction to Management-01\`). Set a primary and a backup video URL; add a video index for navigation.
- **Quizzes** – build questions in the question bank with tags and difficulty; quizzes pick questions by rule. Embed a quiz in a video at a timestamp.
- **Assignments** – set rubric, due date and resubmission rule. Similarity reports arrive automatically; grade against the rubric.
- **Live classes** – your sessions come from the batch timetable. Start from *My classes*; attendance syncs from Teams after the class.
- **Papers** – generate exam papers from the bank (sets A/B), lock them before the exam.
- **Analytics** – see fast and slow learners, at-risk students and content feedback per chapter.`,
  },
  {
    slug: 'admin-quick-start', source: { file: 'admin.md' }, audience: 'admin', title: 'Admin quick start', order: 9,
    body_md: `# Admin quick start

1. **Programs** – create a program with fee structure, eligibility, grading and promotion rules. Clone a curriculum from an existing program to start fast.
2. **Batches & semesters** – add an intake, set semester dates and exam windows, build the weekly timetable and generate sessions.
3. **Admissions** – verify documents, shortlist, and enrol fee-paid applicants in bulk. Enrolment IDs, mentors, batch groups and workspace emails are created automatically.
4. **Exams** – open registration, schedule exams, assign evaluators, moderate, process results and run promotion.
5. **Fees** – invoices, receipts, refunds and ERP sync. **Compliance** – policy documents, retention, audit logs and the UGC checklist.
6. **Settings** – branding, notification templates, API keys, mentor cap and session limits.`,
  },
  {
    slug: 'mentor-quick-start', source: { file: 'mentor.md' }, audience: 'mentor', title: 'Mentor quick start', order: 10,
    body_md: `# Mentor quick start

Your dashboard lists your mentees with a **risk score** (login gaps, attendance, quiz average, overdue work). Sort by risk and reach out to the top of the list first.

- Log every call, email or meeting as an **interaction**; escalate to the OL cell when needed.
- Use the **mentor group** chat for announcements to all mentees.
- Students can book a slot from your published availability.
- Monthly: review the velocity report and submit the mentoring summary.`,
  },
];
