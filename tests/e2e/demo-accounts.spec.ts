import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { login } from "./helpers";
import { withDb } from "./db";

// Every demo.* account (scripts/demo-accounts.mjs) signs in and every screen of its role opens without an error.
// Screenshots go to docs/demo/shots (gitignored) for the demo guide. Run with DEMO_SHOTS=1 to keep them.
const PW = process.env.DEMO_PASSWORD ?? "";
const D = "srisriuniversity.edu.in";
const SHOTS = path.join(__dirname, "..", "..", "docs", "demo", "shots");
test.skip(!PW, "DEMO_PASSWORD not set");
test.describe.configure({ mode: "serial" });

async function visit(page: Page, name: string, url: string, expectText?: RegExp) {
  const res = await page.goto(url, { waitUntil: "domcontentloaded" });
  expect(res?.status() ?? 200, `${url} status`).toBeLessThan(400);
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
  await expect(page.locator("text=Something went wrong"), url).toHaveCount(0);
  await expect(page.locator("text=Application error"), url).toHaveCount(0);
  await expect(page.locator("text=This page could not be found"), url).toHaveCount(0);
  expect(new URL(page.url()).pathname, `${url} redirected to login`).not.toMatch(/^\/login/);
  if (expectText) await expect(page.locator("main").first()).toContainText(expectText, { timeout: 15_000 });
  if (process.env.DEMO_SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  }
}

const ids = async (code: string) => withDb(async (q) => {
  const [st] = await q(`select p.id from profiles p where p.email = $1`, [`demo.${code.toLowerCase()}.student1@${D}`]);
  const [subj] = await q(`select s.id from subjects s join programs p on p.id = s.program_id join semesters sm on sm.id = s.semester_id where p.code = $1 and sm.number = 1 order by s.code limit 1`, [code]);
  const [vid] = await q(`select i.id, c.id chapter from content_items i join chapters c on c.id = i.chapter_id join modules m on m.id = c.module_id where m.subject_id = $1 and i.type = 'video' and i.deleted_at is null order by m."order", c."order", i."order" limit 1`, [subj.id]);
  const [enr] = await q(`select e.id from enrolments e where e.student_id = $1`, [st.id]);
  const [prog] = await q(`select id from programs where code = $1`, [code]);
  const [exam] = await q(`select e.id from exams e join exam_schedules s on s.id = e.exam_schedule_id where s.name = $1`, [`Demo exam ${code}`]);
  return { student: st.id as string, subject: subj.id as string, chapter: vid.chapter as string, video: vid.id as string, enrolment: enr.id as string, program: prog.id as string, exam: exam.id as string };
});

for (const code of ["BBA", "MCA"]) {
  const p = code.toLowerCase();

  test(`${code} student: dashboard, courses, lecture video, quizzes, assignments, exams, fees and services`, async ({ page }) => {
    test.setTimeout(300_000);
    const x = await ids(code);
    await login(page, `demo.${p}.student1@${D}`, PW);
    await visit(page, `${p}-student-01-dashboard`, "/student");
    await visit(page, `${p}-student-02-subjects`, "/student/subjects");
    await visit(page, `${p}-student-03-subject`, `/student/subjects/${x.subject}`);
    await visit(page, `${p}-student-04-lecture`, `/student/subjects/${x.subject}/chapters/${x.chapter}?item=${x.video}`);
    // The lecture streams from Google Drive through the LMS (byte ranges).
    const r = await page.request.get(`/api/content/media/${x.video}`, { headers: { Range: "bytes=0-1023" } });
    expect(r.status(), "lecture streams from Drive").toBe(206);
    for (const [n, u] of [["05-assignments", "/student/assignments"], ["06-exams", "/student/exams"], ["07-results", "/student/results"], ["08-progress", "/student/progress"],
      ["09-calendar", "/student/calendar"], ["10-classes", "/student/classes"], ["11-fees", "/student/fees"], ["12-mentor", "/student/mentor"], ["13-forums", "/student/forums"],
      ["14-groups", "/student/groups"], ["15-announcements", "/student/announcements"], ["16-certificates", "/student/certificates"], ["17-journal", "/student/journal"],
      ["18-feedback", "/student/feedback"], ["19-support", "/student/support"], ["20-guide", "/student/guide"], ["21-profile", "/me/profile"], ["22-exam-checks", `/exam/${x.exam}/checks`]] as const) {
      await visit(page, `${p}-student-${n}`, u);
    }
  });

  test(`${code} faculty: teaching workspace`, async ({ page }) => {
    test.setTimeout(300_000);
    const x = await ids(code);
    await login(page, `demo.${p}.faculty@${D}`, PW);
    for (const [n, u] of [["01-dashboard", "/faculty"], ["02-subjects", "/faculty/subjects"], ["03-subject", `/faculty/subjects/${x.subject}`], ["04-outcomes", `/faculty/subjects/${x.subject}/outcomes`],
      ["05-questions", "/faculty/questions"], ["06-quizzes", "/faculty/quizzes"], ["07-assignments", "/faculty/assignments"], ["08-sessions", "/faculty/sessions"], ["09-students", "/faculty/students"],
      ["10-evaluation", "/faculty/evaluation"], ["11-doubts", "/faculty/doubts"], ["12-forums", "/faculty/forums"], ["13-groups", "/faculty/groups"], ["14-analytics", "/faculty/analytics"],
      ["15-calendar", "/faculty/calendar"], ["16-question-papers", "/faculty/question-papers"], ["17-papers", "/faculty/papers"], ["18-tasks", "/faculty/tasks"], ["19-announcements", "/faculty/announcements"], ["20-guide", "/faculty/guide"]] as const) {
      await visit(page, `${p}-faculty-${n}`, u);
    }
  });

  test(`${code} mentor and evaluator`, async ({ page }) => {
    test.setTimeout(240_000);
    const x = await ids(code);
    await login(page, `demo.${p}.mentor@${D}`, PW);
    for (const [n, u] of [["01-dashboard", "/mentor"], ["02-learners", "/mentor/learners"], ["03-learner", `/mentor/learners/${x.student}`], ["04-messages", "/mentor/messages"], ["05-chat", "/mentor/chat"], ["06-interactions", "/mentor/interactions"], ["07-sessions", "/mentor/sessions"]] as const) {
      await visit(page, `${p}-mentor-${n}`, u);
    }
    await page.context().clearCookies();
    await login(page, `demo.${p}.evaluator@${D}`, PW);
    for (const [n, u] of [["01-dashboard", "/evaluator"], ["02-papers", "/evaluator/papers"], ["03-scripts", "/evaluator/scripts"]] as const) await visit(page, `${p}-evaluator-${n}`, u);
  });
}

test("admin: programmes, students, exams, fees, results, reports", async ({ page }) => {
  test.setTimeout(400_000);
  const b = await ids("BBA");
  await login(page, `demo.admin@${D}`, PW);
  for (const [n, u] of [["01-dashboard", "/admin"], ["02-programs", "/admin/programs"], ["03-program", `/admin/programs/${b.program}`], ["04-subject", `/admin/programs/${b.program}/subjects/${b.subject}`],
    ["05-coverage", `/admin/coverage?program=${b.program}`], ["06-batches", "/admin/batches"], ["07-students", "/admin/students"], ["08-student", `/admin/students/${b.enrolment}`], ["09-insights", `/admin/students/${b.enrolment}/insights`],
    ["10-import", "/admin/students/import"], ["11-mentors", "/admin/mentors"], ["12-timetable", "/admin/timetable"], ["13-exams", "/admin/exams"], ["14-question-papers", "/admin/question-papers"],
    ["15-results", "/admin/results"], ["16-degrees", "/admin/results/degrees"], ["17-fees", "/admin/fees"], ["18-payments", "/admin/fees/payments"], ["19-refunds", "/admin/fees/refunds"],
    ["20-analytics", "/admin/analytics"], ["21-reports", "/admin/reports"], ["22-announcements", "/admin/announcements"], ["23-support", "/admin/support"], ["24-tasks", "/admin/tasks"],
    ["25-compliance", "/admin/compliance"]] as const) {
    await visit(page, `admin-${n}`, u);
  }
});

test("super admin, proctor and helpdesk", async ({ page }) => {
  test.setTimeout(300_000);
  await login(page, `demo.superadmin@${D}`, PW);
  for (const [n, u] of [["01-users", "/admin/users"], ["02-api-keys", "/admin/users/api-keys"], ["03-settings", "/admin/settings"], ["04-audit", "/admin/audit"], ["05-grace", "/admin/results/grace"],
    ["06-retention", "/admin/compliance/retention"], ["07-compliance-docs", "/admin/compliance/documents"], ["08-reviews", "/admin/compliance/reviews"]] as const) {
    await visit(page, `superadmin-${n}`, u);
  }
  await page.context().clearCookies();
  await login(page, `demo.proctor@${D}`, PW);
  for (const [n, u] of [["01-live", "/proctor"], ["02-incidents", "/proctor/incidents"]] as const) await visit(page, `proctor-${n}`, u);
  await page.context().clearCookies();
  await login(page, `demo.helpdesk@${D}`, PW);
  for (const [n, u] of [["01-queue", "/helpdesk"], ["02-helpcenter", "/helpcenter"]] as const) await visit(page, `helpdesk-${n}`, u);
});
