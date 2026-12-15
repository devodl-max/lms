# UGC inspection — live demonstration script

**For:** the OL Cell presenter and one co-presenter (driving a second browser).
**Length:** 45 minutes, plus 15 minutes for questions.
**Goal:** show every *must-comply* item working, in the order an inspector thinks about a learner's journey. Then show the evidence (compliance matrix, policies, logs).

Use the live matrix at **Admin → Compliance (UGC)** as the checklist. ★ items are must-comply, and each row names the screen to open and the automated test that proves it.

---

## Before the visit (day before)

1. **Reset the demo data** on the demo project only, never on production: `pnpm db:seed`.
2. **Run the checks.** Every one must pass:
   - `pnpm exec playwright test -c tests/playwright.config.ts`: the full end-to-end suite, application → certificate.
   - `node scripts/security-probe.mjs`: prints `no leaks`.
   - `node tests/smoke/a11y-scan.mjs`: every page `ok`, in light and dark themes.
3. Print `docs/COMPLIANCE_MATRIX.md` (139 items) and the policy documents under `docs/policies/`.
4. **Prepare two browsers:**
   - A: presenter, a laptop on the projector.
   - B: co-presenter, an Android phone mirrored to the screen, with low-bandwidth mode on.
5. Have these sign-ins ready. All demo accounts use the password `Ssu@2026!` on the **Staff** tab of `/login`.

| Role | Account | Used in step |
|---|---|---|
| Admin (OL Cell) | admin.olcell@srisriuniversity.edu.in | 2, 9, 10, 12 |
| Learner | student05@srisriuniversity.edu.in | 3–6 |
| Faculty | faculty.anjali@srisriuniversity.edu.in | 7 |
| Mentor | mentor.suresh@srisriuniversity.edu.in | 8 |
| Evaluator | evaluator.meera@srisriuniversity.edu.in | 9 |
| Proctor | proctor.ravi@srisriuniversity.edu.in | 9 |
| Graduate | student39@srisriuniversity.edu.in | 11 |

**If anything fails during the demo:** say "let me show you the recorded proof" and open the matching Playwright report (`pnpm exec playwright show-report`). Every ★ item has a passing test listed in the matrix.

---

## 1. First impression — public site (3 min) · browser A, signed out

- `/`: the iconic SSU building, the tagline *Best of East and West*, programmes, "Why SSU Online", the founder, the campus and contact.
- `/help` and `/sitemap` ★: the learning flow, assessment rules and a site map for each role.
- Scroll to the footer and switch to **Dark**, then back to **Light**. Mention that it meets WCAG 2.1 AA in both themes.
- **Say:** "Every public page is checked automatically for accessibility; contrast meets AA."

## 2. Admission and sign-in (4 min) · A, then B

- **Say:** "Admission (application, DigiLocker Aadhaar ★, ABC / APAAR ID, documents, admission fee) runs on the University's admissions portal. Each admitted learner's login ID (email) and password come from there into this LMS through the import API."
- A (admin): open `/admin/students`. Show a learner with enrolment ID, mentor ★, Aadhaar-verified flag and ABC ID; show **Import** (CSV with an optional password column) as the manual fallback for the portal feed.
- B: open `/login`, Student tab: email + password + CAPTCHA ★. Show **Forgot password?** at `/forgot-password` (one-time link, valid 1 hour) and **Change password** at `/me/security`.

## 3. Fees and enrolment (2 min) · B

- `/student/fees`: instalments, online payment (Razorpay mock) and the receipt PDF with a unique `SSU/RCPT/2026/…` number.
- The enrolment ID, mentor assignment ★ and ID card exist from the first sign-in; the welcome message explains how to sign in.

## 4. The learner's day (5 min) · B as student05

- `/student`: the **Today** panel shows the semester week, the next class with **Join** (it opens 15 minutes before start), and what is due next with the overdue count.
- **Low-bandwidth mode** in the sidebar: decorative images drop and video switches to audio-only.

## 5. Learning (6 min) · A as student05

- **My Subjects:**
  - Module → Chapter structure ★ and content names such as `U1-Introduction to Management-01` ★.
  - Chapters unlock when the previous chapter's quiz is passed. Open a locked chapter to show the rule.
- **Chapter player:**
  - video index, in-video quiz checkpoint ★, primary and backup host ★ ("Use backup")
  - faculty chat beside the video, like/dislike and comment
  - **Mark as done** on notes and PDFs
- **Say:** "Completion needs real watch time. A learner cannot fake progress, even through the API; there is a test for that."

## 6. Assessment (5 min) · A as student05

- Take a chapter quiz, then show the result page.
- **Assignments:** submit a text answer and point out the similarity check (Turnitin ★, mock adapter).
- **Exams → Exam registration & hall tickets:** hall-ticket PDF.
- **Exam room** (use the "S9 schedule" demo exam, or describe it from the recorded test run):
  - device check, face-match identity verification ★, consent
  - full-screen mode, timer, autosave, scratchpad ★

## 7. Faculty (4 min) · A as faculty.anjali

- `/faculty`: today's classes, and **at-risk learners with reasons** ★ (fast/slow learner identification ★ on the subject page).
- `/faculty/analytics` ★: score distribution, chapter completion, attendance. Click **Show data** under a chart to show the accessible table.
- Grade an assignment with the rubric (the late penalty is applied automatically).

## 8. Mentor (2 min) · A as mentor.suresh

- Mentees by risk; log an interaction (the UGC mentor log), which shows on the learner's profile.
- **Say:** "One mentor per 250 learners is enforced (setting under Admin → Settings → Limits)."

## 9. Evaluation, proctoring and results (6 min)

- **Evaluator:** the script queue is **blind**, with no names. Mark long answers.
- **Proctor:** the live grid shows flags (tab switch, eye-tracking ★, AI). Open an attempt and show the timeline. Terminating requires a reason, and a terminated attempt's result is *withheld*.
- **Admin → Results & Promotion:**
  - Compute, then Publish. Publish stays disabled while scripts are still being marked.
  - Promotion engine; marksheets.
  - Re-evaluation: a raised mark updates the published result, SGPA and CGPA immediately.

## 10. Data protection and retention (3 min) · A as admin

- **Admin → Compliance → Retention** ★: proctoring recordings are kept ≥ 5 years (`retention_until`), with a legal-hold toggle.
- `/privacy` and `/server-location`: the published policy and data location.
- **Audit logs:** show today's events, with IP and device.
- **Say:** "Learners see classmates' names only; personal details are need-to-know, and evaluators can never see whose script they mark. This is tested on every release by `scripts/security-probe.mjs`."

## 11. Certification (3 min) · A as admin, then the graduate

- **Results → Degrees & alumni:** issue the degree certificate (it is created *awaiting approval*), then sign in as the super admin and **Approve** it (maker-checker). Only then can the learner download it, an email goes out, and the **verify** link (public, no sign-in) shows "Valid certificate".
- **Reissue** (with a reason): the old QR now says *revoked*, and a corrected certificate exists.
- As student39: Results shows SGPA by semester as a chart, and Certificates offers the downloadable PDF.

## 12. Close with the evidence (2 min) · A as admin

- **Admin → Compliance (UGC):** the 139 items with status, where to see each, and the automated test proving it. Filter to ★.
- Hand over the printed `COMPLIANCE_MATRIX.md`, `REVIEW_LOG.md` (the 21-stage review) and the policy set.

---

## Likely questions and where to answer them

| Question | Show |
|---|---|
| "How do you know it scales?" | `docs/LOAD_TEST.md` (Stage 20 results) and the exam concurrency test (200 autosaves, one submit winner) |
| "Where is the data?" | `/server-location` and Admin → Settings → Server |
| "What if the video host is down?" | Player → **Use backup**; it switches automatically on error |
| "How are slow learners helped?" | Faculty subject page (learning path, revise list); mentor risk list; weekly at-risk alerts |
| "Can a student cheat the progress or grades?" | REVIEW_LOG Stages 6, 8, 9 and 17: database-enforced; tests listed in the matrix |
| "Accessibility?" | REVIEW_LOG Stage 16: axe WCAG 2.1 AA on 18 pages, light and dark; skip links; keyboard |
