// Adds v2 review evidence (the e2e spec that proves an item) and what changed, to compliance-matrix.json.
// Idempotent. Run: node scripts/compliance-evidence.mjs && node scripts/compliance-matrix.mjs
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../apps/web/src/lib/compliance-matrix.json", import.meta.url);
const data = JSON.parse(readFileSync(file, "utf8"));
const E = (...s) => s.map((x) => `tests/e2e/${x}`).join(" · ");

// index → [evidence, v2 note]
const MAP = {
  0: [E("stage-14-roles.spec.ts", "stage-17-security.spec.ts"), "Least-privilege staff writes; need-to-know profiles (Stages 14, 17)"],
  1: [E("stage-01-application.spec.ts"), "OTP throttle + lockout after 5 wrong codes (Stage 1)"],
  3: [E("public.spec.ts")],
  4: [E("stage-15-communications.spec.ts"), "Privileged profile fields locked; DOB/category locked after enrolment (Stage 15)"],
  5: [E("stage-05-dashboard.spec.ts"), "Today panel: semester week, next class, due next (Stage 5)"],
  6: [E("lifecycle.spec.ts")],
  8: [E("stage-08-assessment.spec.ts")],
  11: [E("stage-06-learning.spec.ts")],
  14: [E("stage-06-learning.spec.ts")],
  19: [E("stage-12-admin-config.spec.ts"), "Platform default for new content now applies (Stage 12)"],
  20: [E("stage-06-learning.spec.ts"), "Continue follows module → chapter order (Stage 6)"],
  21: [E("stage-06-learning.spec.ts"), "Locks enforced in the database, incl. quizzes and progress (Stage 6)"],
  22: [E("stage-06-learning.spec.ts")],
  24: [E("stage-13-faculty.spec.ts"), "Learner-facing pace wording; risk model fixed (Stages 6, 13)"],
  25: [E("stage-13-faculty.spec.ts", "stage-18-charts.spec.ts")],
  31: [E("stage-07-timetable.spec.ts", "stage-15-communications.spec.ts"), "Class change notices; learner email/SMS preferences (Stages 7, 15)"],
  33: [E("public.spec.ts", "stage-16-access.spec.ts")],
  34: [E("stage-08-assessment.spec.ts")],
  35: [E("stage-08-assessment.spec.ts"), "Deadline, attempt limit and grading state enforced in the database (Stage 8)"],
  36: [E("stage-08-assessment.spec.ts")],
  37: [E("stage-08-assessment.spec.ts", "stage-10-results.spec.ts")],
  38: [E("stage-08-assessment.spec.ts"), "One question format; MCQ/True-False grading fixed (Stage 8)"],
  39: [E("stage-09-exam.spec.ts")],
  41: [E("stage-08-assessment.spec.ts")],
  42: [E("stage-05-dashboard.spec.ts", "public.spec.ts")],
  47: [E("stage-05-dashboard.spec.ts")],
  48: [E("stage-17-security.spec.ts"), "HSTS + Content-Security-Policy (Stage 17)"],
  51: [E("lifecycle.spec.ts", "stage-09-exam.spec.ts")],
  53: [E("stage-17-security.spec.ts"), "API probe: no leaks across 5 roles + 4 storage buckets (Stage 17)"],
  54: [E("stage-14-roles.spec.ts")],
  55: [E("stage-16-access.spec.ts"), "Skip link; WCAG 2.1 AA (axe) light and dark (Stage 16)"],
  57: [E("stage-16-access.spec.ts")],
  60: [E("stage-18-charts.spec.ts"), "Charts with text summaries and data tables (Stage 18)"],
  61: [E("public.spec.ts")],
  68: [E("stage-07-timetable.spec.ts")],
  71: [E("stage-07-timetable.spec.ts")],
  76: [E("stage-08-assessment.spec.ts"), "In-video checkpoints can no longer answer chapter quizzes (Stage 8)"],
  81: [E("stage-12-admin-config.spec.ts"), "Setting now gates 'Add to LinkedIn' on certificates (Stage 12)"],
  83: [E("stage-08-assessment.spec.ts")],
  87: [E("stage-04-enrolment.spec.ts")],
  90: [E("stage-14-roles.spec.ts"), "Mentor log is mentor-write only; IST times (Stages 14, 17)"],
  91: [E("stage-05-dashboard.spec.ts")],
  92: [E("stage-13-faculty.spec.ts")],
  94: [E("stage-18-charts.spec.ts"), "Admissions funnel; at-risk over all learners (Stage 18)"],
  95: [E("stage-13-faculty.spec.ts", "stage-18-charts.spec.ts"), "dropout_risk() fixed — it never ran before v2 (Stage 13)"],
  96: [E("stage-09-exam.spec.ts", "stage-14-roles.spec.ts"), "Atomic flags; terminated attempts withheld (Stages 9, 14)"],
  99: [E("stage-09-exam.spec.ts")],
  101: [E("stage-09-exam.spec.ts")],
  103: [E("stage-09-exam.spec.ts")],
  104: [E("stage-07-timetable.spec.ts", "stage-09-exam.spec.ts"), "Exam times entered in IST (Stage 14)"],
  105: [E("stage-09-exam.spec.ts"), "Hall-ticket numbers unique under concurrency (Stage 9)"],
  106: [E("stage-08-assessment.spec.ts", "stage-09-exam.spec.ts")],
  107: [E("stage-10-results.spec.ts"), "Blind marking enforced in the API (Stage 17)"],
  108: [E("stage-10-results.spec.ts"), "Internal marks fair; credit-weighted CGPA; publish waits for marking (Stages 8, 10)"],
  110: [E("stage-08-assessment.spec.ts")],
  111: [E("stage-08-assessment.spec.ts")],
  112: [E("lifecycle.spec.ts", "stage-03-fees.spec.ts")],
  113: [E("stage-03-fees.spec.ts")],
  114: [E("stage-03-fees.spec.ts")],
  117: [E("stage-09-exam.spec.ts"), "Concurrency stress on exam writes (Stage 9); load test (Stage 20)"],
  119: [E("stage-06-learning.spec.ts")],
  120: [E("stage-06-learning.spec.ts"), "Notes/PDFs count towards progress via Mark as done (Stage 6)"],
  121: [E("stage-08-assessment.spec.ts")],
  123: [E("lifecycle.spec.ts", "stage-11-certificates.spec.ts")],
  124: [E("stage-11-certificates.spec.ts"), "Reissue / revoke with a public trail (Stage 11)"],
  125: [E("stage-11-certificates.spec.ts")],
  130: [E("stage-05-dashboard.spec.ts")],
  132: [E("stage-05-dashboard.spec.ts")],
  138: [undefined, "docs/REVIEW_LOG.md — 21-stage review with verdicts"],
};
for (const [i, [evidence, v2]] of Object.entries(MAP)) {
  const it = data.items[Number(i)];
  if (!it) throw new Error(`no item ${i}`);
  if (evidence) it.evidence = evidence;
  if (v2) it.v2 = v2;
}
data.reviewedAt = new Date().toISOString().slice(0, 10);
writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
console.log(`evidence on ${Object.values(MAP).filter(([e]) => e).length} items`);
