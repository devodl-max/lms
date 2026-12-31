import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { login } from "./helpers";
import { withDb as withDbOnce } from "./db";

// The actions shown in the management demo, done the way a person does them, with the demo.* accounts
// (scripts/demo-accounts.mjs). Changes demo data only; reset afterwards with
//   node scripts/demo-accounts.mjs --remove && node scripts/demo-accounts.mjs
const PW = process.env.DEMO_PASSWORD ?? "";
const D = "srisriuniversity.edu.in";
const SHOTS = path.join(__dirname, "..", "..", "docs", "demo", "shots");
test.skip(!PW, "DEMO_PASSWORD not set");
test.describe.configure({ mode: "serial" });

// This machine's DNS occasionally drops a lookup (ENOTFOUND); retry the DB call rather than fail the demo flow.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function withDb<T>(fn: (q: (sql: string, params?: unknown[]) => Promise<Record<string, any>[]>) => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await withDbOnce(fn); } catch (e) {
      if (i >= 4 || !/ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT/.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function shot(page: Page, name: string) {
  if (!process.env.DEMO_SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

const pick = (code: string) => withDb(async (q) => {
  const [st] = await q(`select id from profiles where email = $1`, [`demo.${code.toLowerCase()}.student1@${D}`]);
  const [subj] = await q(`select s.id from subjects s join programs p on p.id = s.program_id join semesters sm on sm.id = s.semester_id where p.code = $1 and sm.number = 1 order by s.code limit 1`, [code]);
  const [quiz] = await q(`select id from quizzes where subject_id = $1 and published and quiz_type = 'chapter_end'
    and not exists (select 1 from quiz_attempts a where a.quiz_id = quizzes.id and a.student_id = $2) order by created_at limit 1`, [subj.id, st.id]);
  const [asg] = await q(`select id, rubric from assignments a where subject_id = $1 and not exists (select 1 from submissions s where s.assignment_id = a.id and s.student_id = $2) order by due_at nulls last limit 1`, [subj.id, st.id]);
  return { student: st.id as string, subject: subj.id as string, quiz: quiz?.id as string | undefined, assignment: asg?.id as string | undefined, rubric: (asg?.rubric ?? []) as { criterion: string; max: number }[] };
});

for (const code of ["BBA", "MCA"]) {
  const p = code.toLowerCase();

  test(`${code}: student pays the fee due and downloads the receipt`, async ({ page }) => {
    test.setTimeout(180_000);
    await login(page, `demo.${p}.student2@${D}`, PW);
    await page.goto("/student/fees");
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
    await shot(page, `${p}-flow-01-fee-due`);
    await page.getByRole("button", { name: /Pay now/ }).first().click();
    await page.waitForURL(/mock-checkout/, { timeout: 60_000 });
    await shot(page, `${p}-flow-02-checkout`);
    await page.getByRole("button", { name: /^Pay ₹/ }).click();
    await page.waitForURL(/\/student\/fees(\?|$)/, { timeout: 60_000 });
    await expect(page.getByRole("link", { name: /Receipt/ }).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, `${p}-flow-03-paid`);
    const href = await page.getByRole("link", { name: /Receipt/ }).first().getAttribute("href");
    const pdf = await page.request.get(href!);
    expect(pdf.status()).toBe(200);
  });

  test(`${code}: student takes a quiz and submits an assignment; faculty grades it`, async ({ page }) => {
    test.setTimeout(300_000);
    const x = await pick(code);
    expect(x.quiz, "an unattempted quiz").toBeTruthy();
    expect(x.assignment, "an unsubmitted assignment").toBeTruthy();
    await login(page, `demo.${p}.student1@${D}`, PW);

    await page.goto(`/student/quizzes/${x.quiz}`);
    await shot(page, `${p}-flow-04-quiz`);
    await page.getByRole("button", { name: /start quiz/i }).click();
    await page.waitForURL(/\/attempt\//, { timeout: 60_000 });
    const radio = page.getByRole("radio").first();
    if (await radio.count()) await radio.click();
    await shot(page, `${p}-flow-05-quiz-attempt`);
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: /submit/i }).last().click();
    await page.waitForURL(/\/result\//, { timeout: 60_000 });
    await expect(page.getByRole("heading", { name: /Quiz (passed!|result)/ })).toBeVisible();
    await shot(page, `${p}-flow-06-quiz-result`);

    await page.goto(`/student/assignments/${x.assignment}`);
    await page.getByPlaceholder(/Type your answer here/).fill(`Demo answer for ${code}: the key ideas of this unit, explained with an example from everyday business and computing practice.`);
    await shot(page, `${p}-flow-07-assignment`);
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(page.getByText(/Submitted \(attempt 1\)/)).toBeVisible({ timeout: 60_000 });

    await page.context().clearCookies();
    await login(page, `demo.${p}.faculty@${D}`, PW);
    await page.goto(`/faculty/assignments/${x.assignment}/submissions`);
    const row = page.getByRole("row").filter({ hasText: code === "BBA" ? "Ananya" : "Sneha" });
    await row.getByRole("button", { name: "Grade" }).click();
    const dlg = page.getByRole("dialog");
    if (x.rubric.length) for (const r of x.rubric) await dlg.getByLabel(r.criterion, { exact: true }).fill(String(Math.round(r.max * 0.8)));
    else await dlg.getByRole("spinbutton").first().fill("8");
    await dlg.locator("textarea").fill("Good understanding. Add one more worked example next time.");
    await shot(page, `${p}-flow-08-grading`);
    await dlg.getByRole("button", { name: "Save grade" }).click();
    await expect(page.getByText(/Saved .* marks/)).toBeVisible({ timeout: 30_000 });
    const g = await withDb(async (q) => (await q(`select marks from submissions where assignment_id = $1 and student_id = $2`, [x.assignment, x.student]))[0]);
    expect(g.marks).not.toBeNull();
  });

  test(`${code}: student messages the mentor and raises a ticket; mentor and helpdesk see them`, async ({ page }) => {
    test.setTimeout(240_000);
    const stamp = `${code} demo ${Date.now().toString(36)}`;
    await login(page, `demo.${p}.student1@${D}`, PW);
    await page.goto("/student/mentor");
    await page.getByLabel("Message", { exact: true }).fill(`Namaste, I need help planning my study time (${stamp}).`);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText(stamp).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, `${p}-flow-09-mentor-chat`);

    await page.goto("/helpcenter?tab=new");
    await page.locator('input[name="subject"]').fill(`Video buffering in lecture (${stamp})`);
    await page.locator('textarea[name="body"]').fill("The lecture video buffers on my mobile data connection. Please advise.");
    await shot(page, `${p}-flow-10-ticket`);
    await page.getByRole("button", { name: /Send ticket/ }).click();
    await expect(page.getByText(stamp).first()).toBeVisible({ timeout: 60_000 });

    await page.context().clearCookies();
    await login(page, `demo.${p}.mentor@${D}`, PW);
    const sid = await withDb(async (q) => (await q(`select id from profiles where email = $1`, [`demo.${p}.student1@${D}`]))[0].id as string);
    await page.goto(`/mentor/messages?student=${sid}`);
    await expect(page.getByText(stamp).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, `${p}-flow-11-mentor-inbox`);

    if (code === "BBA") {
      await page.context().clearCookies();
      await login(page, `demo.helpdesk@${D}`, PW);
      await page.goto("/helpcenter?tab=team");
      await expect(page.getByText(stamp).first()).toBeVisible({ timeout: 30_000 });
      await shot(page, `helpdesk-flow-ticket-queue`);
    }
  });
}

test("students sign in with their roll number on the Student tab; a wrong one is refused", async ({ page }) => {
  test.setTimeout(150_000);
  const roll = await withDb(async (q) => (await q(`select e.enrolment_id from enrolments e join profiles p on p.id = e.student_id where p.email = $1`, [`demo.bba.student1@${D}`]))[0].enrolment_id as string);
  const attempt = async (id: string) => {
    await page.goto("/login?tab=student");
    const form = page.locator("form").filter({ has: page.locator('input[name="password"]') }).first();
    await form.locator('input[name="email"]').fill(id);
    await form.locator('input[name="password"]').fill(PW);
    await form.getByRole("checkbox").check();
    await expect(form.getByTestId("captcha")).toHaveAttribute("data-state", "ok", { timeout: 30_000 });
    await form.getByRole("button", { name: /sign in/i }).click();
  };
  await attempt("NO-SUCH-ROLL-123");
  await expect(page.getByText("Incorrect login ID or password")).toBeVisible({ timeout: 30_000 });
  await attempt(roll.toLowerCase());
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  await page.goto("/student");
  await expect(page.locator("main").first()).toContainText("Ananya", { timeout: 30_000 });
  await shot(page, "student-roll-login");
});

// Optional: one real imported student (REAL_ROLL / REAL_PW from docs/students/student-logins.xlsx, never committed).
test("an imported student signs in with the roll number and sees the current semester's subjects", async ({ page }) => {
  test.skip(!process.env.REAL_ROLL || !process.env.REAL_PW, "REAL_ROLL / REAL_PW not set");
  test.setTimeout(150_000);
  await page.goto("/login?tab=student");
  const form = page.locator("form").filter({ has: page.locator('input[name="password"]') }).first();
  await form.locator('input[name="email"]').fill(process.env.REAL_ROLL!);
  await form.locator('input[name="password"]').fill(process.env.REAL_PW!);
  await form.getByRole("checkbox").check();
  await expect(form.getByTestId("captcha")).toHaveAttribute("data-state", "ok", { timeout: 30_000 });
  await form.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  await page.goto("/student/subjects");
  await expect(page.locator("main").first()).toContainText(`Semester ${process.env.REAL_SEM}`, { timeout: 30_000 });
  await expect(page.getByText("Current semester").first()).toBeVisible();
});

test("login page: the eye button shows and hides the password", async ({ page }) => {
  await page.goto("/login?tab=student");
  const form = page.locator("form").filter({ has: page.locator('input[name="password"]') }).first();
  const pw = form.locator('input[name="password"]');
  await pw.fill("Secret-123");
  await expect(pw).toHaveAttribute("type", "password");
  await form.getByRole("button", { name: "Show password" }).click();
  await expect(pw).toHaveAttribute("type", "text");
  await expect(pw).toHaveValue("Secret-123");
  await form.getByRole("button", { name: "Hide password" }).click();
  await expect(pw).toHaveAttribute("type", "password");
});
