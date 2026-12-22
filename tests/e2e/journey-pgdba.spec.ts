import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

/**
 * The client's end-to-end journey on the PGDBA testing programme (seed/seed-testing.mjs):
 * Semester-1 learner takes the proctored exams (simulated camera) → results → promotion → Semester 2 opens;
 * Semester-2 learner passes → DEGREE_ELIGIBLE → admin issues the degree → super admin approves → learner downloads it
 * and is notified. Re-seeds the testing data first and last, so the environment is left ready for manual testing.
 */
test.describe.configure({ mode: "serial" });
// No fake camera flags: the browser has no webcam, so the pages must fall back to the simulated camera.
const ROOT = path.join(__dirname, "..", "..");
const SEM1 = "arjun.sem1@srisriuniversity.edu.in";
const SEM2 = "kavya.sem2@srisriuniversity.edu.in";
const KEY: { subject: string; text: string; answer: string }[] = JSON.parse(fs.readFileSync(path.join(ROOT, "seed", "testing-answer-key.json"), "utf8"));
const reseed = () => execFileSync(process.execPath, [path.join(ROOT, "seed", "seed-testing.mjs")], { cwd: ROOT, stdio: "pipe", timeout: 240_000 });

test.beforeAll(() => { reseed(); });
test.afterAll(() => { reseed(); });

async function studentLogin(page: Page, email: string) {
  await page.goto("/login");
  const form = page.locator("form").filter({ has: page.locator('input[name="password"]') });
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(PASSWORD);
  await form.getByRole("checkbox").check();
  await expect(form.getByTestId("captcha")).toHaveAttribute("data-state", "ok", { timeout: 30_000 });
  await form.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
}

/** Register (once) and write every exam of the learner's open schedule with the answer key. */
async function writeOpenExams(page: Page, email: string, scheduleLike: string) {
  const exams = await withDb(async (q) => q(`select x.id, s.code from exams x join exam_schedules es on es.id = x.exam_schedule_id join subjects s on s.id = x.subject_id where es.name like $1 order by s.code`, [scheduleLike]));
  await page.goto("/student/exams");
  await page.getByRole("button", { name: /Register for 2 exams/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select count(*)::int n from exam_registrations r join profiles p on p.id = r.student_id where p.email = $1 and r.exam_id = any($2)`, [email, exams.map((e) => e.id)]))[0].n)).toBe(2);
  for (const exam of exams) {
    await page.goto(`/exam/${exam.id}/checks`);
    await expectNoServerError(page);
    await page.getByRole("button", { name: /Allow camera & microphone/ }).click();
    await expect(page.getByText(/Camera \(simulated, test mode\)/)).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /^Continue/ }).click();
    await page.getByRole("button", { name: /Capture photo/ }).click();
    await page.getByRole("button", { name: /Verify identity/ }).click();
    await expect(page.getByRole("button", { name: /^Continue/ })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole("button", { name: /^Continue/ }).click();
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: /^Continue/ }).click();
    await page.getByRole("button", { name: /Start exam/ }).click();
    await page.waitForURL(/\/room/, { timeout: 30_000 });
    const key = KEY.filter((k) => k.subject === exam.code);
    for (let i = 0; i < 10; i++) {
      const body = await page.locator("main").innerText();
      const k = key.find((x) => body.includes(x.text));
      expect(k, `question ${i + 1} of ${exam.code} found in the answer key`).toBeTruthy();
      await page.getByRole("radio", { name: new RegExp(k!.answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
      if (i < 9) await page.getByRole("button", { name: /Save & next/ }).click();
    }
    await page.getByRole("button", { name: /Submit exam/ }).first().click();
    await page.getByRole("button", { name: /Submit now/ }).click();
    await page.waitForURL(/\/done/, { timeout: 60_000 });
  }
  return exams;
}

async function publishAndPromote(page: Page, cohort: "Jul-2026" | "Jan-2026", semester: number) {
  const ids = await withDb(async (q) => (await q(`select p.id program, b.id batch, bs.id bs from programs p join batches b on b.program_id = p.id and b.intake_label = $1 join batch_semesters bs on bs.batch_id = b.id join semesters s on s.id = bs.semester_id and s.number = $2 where p.code = 'PGDBA'`, [cohort, semester]))[0]);
  page.on("dialog", (d) => d.accept());
  await page.goto(`/admin/results?program=${ids.program}&batch=${ids.batch}&bs=${ids.bs}`);
  await expectNoServerError(page);
  await page.getByRole("button", { name: /Publish results/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select results_published_at from batch_semesters where id = $1`, [ids.bs]))[0].results_published_at), { timeout: 30_000 }).not.toBeNull();
  // Publishing promotes on its own (rule: clear at least 50% of the papers); re-checking is idempotent.
  await page.reload();
  await page.getByRole("button", { name: /Re-check promotion/ }).click();
  await expect(page.getByText(/Promotion checked for/)).toBeVisible({ timeout: 30_000 });
  return ids;
}

test("a learner signs in with login ID and password; admissions are archived", async ({ page, request }) => {
  expect((await request.get("/apply")).status()).toBe(404);
  await studentLogin(page, SEM1);
  await expect(page).toHaveURL(/\/student/);
  await expect(page.getByText(/Post Graduate Diploma in Business Analytics/).first()).toBeVisible();
});

test("semester 1: proctored exams with the simulated camera → results → promotion opens semester 2", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await studentLogin(page, SEM1);
  await writeOpenExams(page, SEM1, "%Semester 1 (testing window)%");
  const scores = await withDb(async (q) => q(`select a.auto_score, a.status from exam_attempts a join profiles p on p.id = a.student_id where p.email = $1 and a.status = 'submitted'`, [SEM1]));
  expect(scores).toHaveLength(2);
  scores.forEach((s) => expect(Number(s.auto_score)).toBe(70));

  const admin = await (await browser.newContext()).newPage();
  await login(admin, USERS.admin);
  await publishAndPromote(admin, "Jul-2026", 1);
  const enr = await withDb(async (q) => (await q(`select e.current_semester, e.status from enrolments e join profiles p on p.id = e.student_id where p.email = $1`, [SEM1]))[0]);
  expect(enr).toMatchObject({ current_semester: 2, status: "ACTIVE" });

  await page.goto("/student/subjects");
  await expect(page.getByText("Predictive Analytics").first()).toBeVisible();
  await page.goto("/me/notifications");
  await expect(page.getByText(/Promoted to semester 2/).first()).toBeVisible();
});

test("semester 2 → degree eligible → issued → approved by a second person → learner downloads it and is notified", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await studentLogin(page, SEM2);
  await writeOpenExams(page, SEM2, "%Semester 2 (testing window)%");
  const admin = await (await browser.newContext()).newPage();
  await login(admin, USERS.admin);
  await publishAndPromote(admin, "Jan-2026", 2);
  const enrolment = await withDb(async (q) => (await q(`select e.id, e.status from enrolments e join profiles p on p.id = e.student_id where p.email = $1`, [SEM2]))[0]);
  expect(enrolment.status).toBe("DEGREE_ELIGIBLE");

  // Issue (maker).
  await admin.goto("/admin/results/degrees?status=DEGREE_ELIGIBLE");
  const row = admin.getByRole("row").filter({ hasText: "SSU/OL/PGDBA" }).filter({ hasText: /Kavya/ });
  await row.getByRole("button", { name: /^Degree$/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from certificates where enrolment_id = $1 and type = 'degree'`, [enrolment.id]))[0]?.status), { timeout: 30_000 }).toBe("pending_approval");
  // Not visible / not verifiable before approval.
  const cert = await withDb(async (q) => (await q(`select id, qr_token from certificates where enrolment_id = $1 and type = 'degree'`, [enrolment.id]))[0]);
  expect((await page.request.get(`/api/student/certificate/${cert.id}`, { maxRedirects: 0 })).status()).toBe(404);
  // The same admin cannot approve their own issue.
  await admin.reload();
  await admin.getByRole("row").filter({ hasText: /Kavya/ }).getByRole("button", { name: /Approve/ }).click();
  await expect(admin.getByText(/A different person must approve/)).toBeVisible();

  // Approve (checker).
  const sup = await (await browser.newContext()).newPage();
  sup.on("dialog", (d) => d.accept());
  await login(sup, USERS.superadmin);
  await sup.goto("/admin/results/degrees?status=DEGREE_ELIGIBLE");
  await sup.getByRole("row").filter({ hasText: /Kavya/ }).getByRole("button", { name: /Approve/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select c.status, e.status as enrolment from certificates c join enrolments e on e.id = c.enrolment_id where c.id = $1`, [cert.id]))[0]), { timeout: 30_000 }).toMatchObject({ status: "approved", enrolment: "GRADUATED" });

  // Learner: certificate listed, PDF downloads, notification (email + dashboard) received, QR verifies.
  await page.goto("/student/certificates");
  await expect(page.getByText(/degree/i).first()).toBeVisible();
  const dl = await page.request.get(`/api/student/certificate/${cert.id}`, { maxRedirects: 0 });
  expect([302, 303, 307]).toContain(dl.status());
  await page.goto("/me/notifications");
  await expect(page.getByText(/Your degree certificate is ready/).first()).toBeVisible();
  const n = await withDb(async (q) => (await q(`select delivered_channels from notifications n join profiles p on p.id = n.user_id where p.email = $1 and n.type = 'certificate_issued'`, [SEM2]))[0]);
  expect(n.delivered_channels).toContain("email");
  await page.goto(`/verify/${cert.qr_token}`);
  await expect(page.getByText("Valid certificate")).toBeVisible();
});
