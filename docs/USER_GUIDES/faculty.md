# Faculty Quick Guide

This guide covers sign-in, the faculty workspace, how to build and publish content, run live classes, assess and evaluate, and read learner analytics. The platform Help page (`/help`) links to this guide and to the templates mentioned here.

## Getting started

**Sign-in method.** Faculty sign in at `/login` with their University email and password, complete the CAPTCHA, and then enter a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator or similar). **Multi-factor authentication is mandatory** for all staff accounts. On first login you will be asked to scan a QR code to set up the authenticator; save the recovery codes shown. Faculty whose accounts are linked to Microsoft Entra ID can use **Sign in with Microsoft** instead of a password, but the authenticator step still applies.

**Before you teach.** Complete the faculty induction modules U-1 to U-7 (see the *Faculty Training Policy*). Your subjects for the batch appear under My Subjects once the Program Coordinator assigns you. If you also act as a mentor, a workspace switcher in the top bar lets you move between `/faculty` and `/mentor`.

## Navigation

| Item | Route | What it does |
|---|---|---|
| Dashboard | `/faculty` | Today's sessions, pending evaluations, unanswered forum threads, publishing progress per subject, at-risk student count |
| My Subjects | `/faculty/subjects` | Content manager per subject: modules, chapters, uploads, naming check, versions, publish/unpublish, download flag, primary and backup video URLs, unlock rules |
| Question Bank | `/faculty/questions` | Items by subject and chapter: MCQ, true/false, match, short, long; difficulty, marks, tags; import sheet |
| Quizzes | `/faculty/quizzes` | Chapter and subject quizzes, selection rules, randomisation, attempts, pass percent, time limit, in-video checkpoints at a timestamp |
| Assignments | `/faculty/assignments` | Assignment builder with rubric, deadline, resubmission rule, Turnitin toggle; submissions and grading |
| Papers | `/faculty/papers` | Question-paper builder: generation rules (chapter coverage, difficulty mix, marks), multiple sets, preview, lock |
| Class Sessions | `/faculty/sessions` | Your timetable; join as co-organiser; replace the Teams link with Meet/Zoom; mark attendance; attach recording |
| Evaluation | `/faculty/evaluation` | Evaluation queue for assignments and term-end scripts; Turnitin reports; moderation |
| Forums | `/faculty/forums` | Subject forums: reply, pin, moderate |
| Announcements | `/faculty/announcements` | Announcements to your subject (dashboard, email, SMS) with scheduling |
| Analytics | `/faculty/analytics` | Per-student content consumption, watch time, quiz performance, fast/slow learner flags, inactive students, engagement score, forum activity, at-risk list; export |
| Notifications / Site Map | `/me/notifications`, `/sitemap` | Alerts and the full page index |

## Content flow

1. **Structure first.** In My Subjects create modules (3–6 per subject) and chapters (3–6 per module) with estimated hours and the unlock rule. The default rule is "previous chapter quiz passed".
2. **Name correctly.** Every content item must be titled `U<unit>-<Topic>-<two-digit sequence>`, for example `U2-Break-even Analysis-03` is **rejected** because the topic contains a hyphen; use `U2-Breakeven Analysis-03`. The form rejects any other format.
3. **Upload video.** Choose a file and the platform pushes it to Bunny Stream (primary) and YouTube unlisted (backup), filling both URL fields; or paste both URLs yourself. Add index timestamps in the description. Keep videos under 20 minutes.
4. **Fill all four quadrants.** A chapter cannot be published until it has at least one video, one reading item, one quiz and one discussion prompt. Set `Downloadable` only where you want students to download the file.
5. **Publish.** Publishing creates version 1. Any later upload creates a new version with a change note; you can roll back from the version history.
6. **Checkpoints.** In Quizzes, create a short quiz and tick "Embed in video" with the timestamp; the player pauses at that point.
7. **Deadline.** All chapters must be published two weeks before the semester starts; the dashboard shows your progress.

## Assessment rules

- **Quizzes** default to 3 attempts and 40 percent pass; you can change this per quiz. Quizzes are auto-graded; the best attempt counts toward internal marks.
- **Assignments** carry a rubric (criteria and levels), a deadline, a resubmission rule (default: one resubmission, 10 percent late penalty for up to 3 days) and a Turnitin toggle. Grade from the Evaluation queue with the rubric; the similarity report opens beside the submission. Reminders go to students 48 hours and 2 hours before the deadline automatically.
- **Internal marks** are computed from quizzes, assignments, forum participation and attendance using the program's weightage; you can see the computed values under Analytics and raise corrections with the Program Coordinator.
- **Papers.** Build the question bank first (cover every chapter, three difficulty levels). In Papers, set generation rules, the number of sets and marks, preview, then **lock**. Locked papers cannot be edited; items used in a locked paper can only be cloned.
- **Evaluation.** Subjective scripts reach you anonymised. Enter marks per question with the rubric and submit for moderation. Moderate at least 10 percent of scripts when you are the moderator; moderated marks are final.
- **Re-evaluation** requests appear in the Evaluation queue with a reason; respond within the window set by the Controller of Examinations.

## Live classes

Sessions are generated from the batch timetable; a Teams meeting with you as co-organiser is created 7 days ahead. Join from `/faculty/sessions`. You may replace the link with your own Google Meet or Zoom link before the session. Attendance is pulled from the Teams report after the session; use "Mark attendance" to correct it. Recordings from the service account's OneDrive are attached automatically; you can paste a link manually if needed. Use the in-portal side chat for questions during the class and Teams breakout rooms for group work.

## Reading analytics

Open `/faculty/analytics` fortnightly. Fast and slow learners are flagged from completion velocity against the batch median; inactive students (no login for more than 7 days) are listed with their mentor's name; the at-risk list combines inactivity, failed quizzes, missed assignments and low attendance. Use "Message" to nudge students or "Notify mentor" to escalate. Export CSV for the course review.

## FAQs

**I lost my authenticator.** Use a recovery code at `/login`, then re-register the authenticator at `/me/security`. If you have no recovery code, raise a ticket; the Platform Administrator will reset MFA after identity verification.

**The naming check rejects my title.** Use the exact pattern `U<unit>-<Topic>-<two digits>`, for example `U1-Introduction to Management-01`; the topic must not contain a hyphen and the sequence must be two digits.

**A student cannot see the next chapter.** Check the unlock rule on the chapter; use "Override for student" to unlock with a reason.

**Can I edit a quiz after students have attempted it?** You can edit the question text; changes to answers trigger automatic re-grading of previous attempts, which is logged. Items in a locked paper cannot be edited.

**Where are Turnitin reports?** In the Evaluation queue beside each submission, and under the assignment's submissions list.

**Who supports me?** The helpdesk (`/admin/support` or `odl-support@srisriuniversity.edu.in`) for technical issues; the Instructional Design Lead for content design; the Controller of Examinations for exam matters.
