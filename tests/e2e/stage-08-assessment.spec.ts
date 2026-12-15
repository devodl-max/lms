import { test, expect, request as pwRequest } from "@playwright/test";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 8 — quizzes, assignments, Turnitin, continuous evaluation: the honest path works, and grades cannot be forged.
test.describe.configure({ mode: "serial" });

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
let ids: { student: string; quiz: string; assignment: string; other: string; otherAttempt: string | null };

test.beforeAll(async () => {
  ids = await withDb(async (q) => {
    const [st] = await q(`select id from profiles where email = $1`, [USERS.student]);
    const [quiz] = await q(`select qz.id from quizzes qz join chapters c on c.id = qz.chapter_id join modules m on m.id = c.module_id join subjects s on s.id = m.subject_id
        where s.code = 'MBA101' and c.prerequisite_chapter_id is null and qz.published and not qz.is_embedded_in_video and qz.attempts_allowed > 0
          and not exists (select 1 from quiz_attempts a where a.quiz_id = qz.id and a.student_id = $1) order by c."order" desc limit 1`, [st.id]);
    const [asg] = await q(`select a.id from assignments a join subjects s on s.id = a.subject_id where s.code = 'MBA101' and a.due_at > now() + interval '1 day' order by a.due_at limit 1`);
    await q(`delete from submissions where assignment_id = $1 and student_id = $2`, [asg.id, st.id]);
    const [other] = await q(`select e.student_id from enrolments e join profiles p on p.id = e.student_id where p.email <> $1 and e.status = 'ACTIVE' limit 1`, [USERS.student]);
    const [oa] = await q(`select id from quiz_attempts where student_id = $1 and submitted_at is not null limit 1`, [other.student_id]);
    return { student: st.id, quiz: quiz.id, assignment: asg.id, other: other.student_id, otherAttempt: oa?.id ?? null };
  });
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from quiz_attempts where student_id = $1 and quiz_id = $2`, [ids.student, ids.quiz]);
    await q(`delete from submissions where student_id = $1 and assignment_id = $2`, [ids.student, ids.assignment]);
  });
});

async function apiAs(email: string) {
  const ctx = await pwRequest.newContext();
  const res = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email, password: PASSWORD } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const token = (await res.json()).access_token as string;
  return { ctx, headers: { apikey: KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" } };
}

test("learner takes a chapter quiz and submits an assignment; faculty sees the similarity score and grades it", async ({ page }) => {
  test.setTimeout(150_000);
  await login(page, USERS.student);
  await page.goto(`/student/quizzes/${ids.quiz}`);
  await page.getByRole("button", { name: /start quiz/i }).click();
  await page.waitForURL(/\/attempt\//);
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /submit/i }).last().click();
  await page.waitForURL(/\/result\//);
  await expect(page.getByRole("heading", { name: /Quiz (passed!|result)/ })).toBeVisible();
  const att = await withDb(async (q) => (await q(`select submitted_at, max_score from quiz_attempts where student_id = $1 and quiz_id = $2`, [ids.student, ids.quiz]))[0]);
  expect(att.submitted_at).not.toBeNull();
  expect(Number(att.max_score)).toBeGreaterThan(0);

  await page.goto(`/student/assignments/${ids.assignment}`);
  await expectNoServerError(page);
  await page.getByPlaceholder(/Type your answer here/).fill("Strategic plans set direction; operational plans translate them into weekly actions. Stage 8 test answer.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText(/Submitted \(attempt 1\)/)).toBeVisible({ timeout: 30_000 });
  const sub = await withDb(async (q) => (await q(`select id, attempt_no, marks, similarity_score from submissions where student_id = $1 and assignment_id = $2`, [ids.student, ids.assignment]))[0]);
  expect(sub.attempt_no).toBe(1);
  expect(sub.marks).toBeNull();
  expect(sub.similarity_score).not.toBeNull(); // Turnitin (mock) ran

  await page.context().clearCookies();
  await login(page, USERS.faculty);
  await page.goto(`/faculty/assignments/${ids.assignment}/submissions`);
  await expectNoServerError(page);
  await expect(page.getByText("Learners submitted")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Ishaan" });
  await expect(row).toContainText(`${Math.round(Number(sub.similarity_score))}%`);

  // Grade with the rubric (25 + 30 + 20 = 75, on time so no penalty); the learner's internal marks pick it up.
  const ceBefore = await withDb(async (q) => Number((await q(`select compute_internal_marks(e.id, a.subject_id) v from enrolments e, assignments a where e.student_id = $1 and a.id = $2`, [ids.student, ids.assignment]))[0].v));
  await row.getByRole("button", { name: "Grade" }).click();
  const dlg = page.getByRole("dialog");
  for (const [criterion, v] of [["Understanding of concepts", "25"], ["Application and analysis", "30"], ["Structure and presentation", "20"]] as const) await dlg.getByLabel(criterion).fill(v);
  await dlg.getByRole("button", { name: "Save grade" }).click();
  await expect(page.getByText("Saved 75 marks")).toBeVisible();
  const graded = await withDb(async (q) => (await q(`select marks, graded_by from submissions where id = $1`, [sub.id]))[0]);
  expect(Number(graded.marks)).toBe(75);
  const ceAfter = await withDb(async (q) => Number((await q(`select compute_internal_marks(e.id, a.subject_id) v from enrolments e, assignments a where e.student_id = $1 and a.id = $2`, [ids.student, ids.assignment]))[0].v));
  expect(ceAfter).toBeGreaterThan(ceBefore);
});

test("forged grades are refused: own quiz score, own assignment marks, someone else's attempt (failure path)", async () => {
  const { ctx, headers } = await apiAs(USERS.student);
  // 1. A self-made "passed" attempt.
  const forged = await ctx.post(`${SUPA}/rest/v1/quiz_attempts`, { headers, data: { quiz_id: ids.quiz, student_id: ids.student, question_ids: [], score: 10, max_score: 10, passed: true, submitted_at: new Date().toISOString() } });
  expect(forged.status()).toBeGreaterThanOrEqual(400);
  // 2. Rewriting the score of an attempt already graded.
  const raise = await ctx.patch(`${SUPA}/rest/v1/quiz_attempts?student_id=eq.${ids.student}&quiz_id=eq.${ids.quiz}`, { headers, data: { score: 999, passed: true } });
  expect(raise.status()).toBeGreaterThanOrEqual(400);
  // 3. Giving one's own submission full marks.
  const marks = await ctx.patch(`${SUPA}/rest/v1/submissions?student_id=eq.${ids.student}&assignment_id=eq.${ids.assignment}`, { headers, data: { marks: 100 } });
  expect(marks.status()).toBeGreaterThanOrEqual(400);
  // 4. Force-grading a classmate's attempt.
  if (ids.otherAttempt) {
    const steal = await ctx.post(`${SUPA}/rest/v1/rpc/grade_quiz_attempt`, { headers, data: { p_attempt_id: ids.otherAttempt } });
    expect(steal.status()).toBeGreaterThanOrEqual(400);
  }
  const db = await withDb(async (q) => ({
    att: (await q(`select score, max_score from quiz_attempts where student_id = $1 and quiz_id = $2`, [ids.student, ids.quiz])),
    sub: (await q(`select marks from submissions where student_id = $1 and assignment_id = $2`, [ids.student, ids.assignment]))[0],
  }));
  expect(db.att).toHaveLength(1);
  expect(Number(db.att[0].score)).toBeLessThanOrEqual(Number(db.att[0].max_score));
  expect(Number(db.sub.marks)).toBe(75); // the faculty grade, not the forged 100
  await ctx.dispose();
});

test("resubmission limit is enforced and mentors cannot edit submissions (failure path)", async ({ page }) => {
  const { ctx: c0, headers: h0 } = await apiAs(USERS.student);
  // While graded, no further attempt is accepted at all.
  const afterGrade = await c0.post(`${SUPA}/rest/v1/submissions`, { headers: h0, data: { assignment_id: ids.assignment, student_id: ids.student, text_answer: "After grading" } });
  expect(afterGrade.status()).toBeGreaterThanOrEqual(400);
  expect(await afterGrade.text()).toMatch(/already been graded/);
  await c0.dispose();
  // Un-grade (operator) to exercise the attempt limit.
  await withDb((q) => q(`update submissions set marks = null, graded_at = null, graded_by = null where student_id = $1 and assignment_id = $2`, [ids.student, ids.assignment]));

  // A direct API insert is accepted only as a proper next attempt, with grading fields stripped.
  const { ctx, headers } = await apiAs(USERS.student);
  const second = await ctx.post(`${SUPA}/rest/v1/submissions`, { headers: { ...headers, Prefer: "return=representation" }, data: { assignment_id: ids.assignment, student_id: ids.student, text_answer: "Second attempt", marks: 100, similarity_score: 0 } });
  expect(second.ok(), await second.text()).toBeTruthy();
  const row = (await second.json())[0];
  expect(row).toMatchObject({ attempt_no: 2, marks: null, similarity_score: null });
  await ctx.dispose();

  // Two attempts allowed: the third is refused in the UI with the reason.
  await login(page, USERS.student);
  await page.goto(`/student/assignments/${ids.assignment}`);
  const box = page.getByPlaceholder(/Type your answer here/);
  if (await box.count()) {
    await box.fill("Third attempt");
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(page.getByText(/Resubmission limit reached/)).toBeVisible();
  } else {
    await expect(page.getByText(/limit|no further/i).first()).toBeVisible(); // form hidden once the limit is reached
  }
  expect(await withDb(async (q) => (await q(`select count(*)::int n from submissions where student_id = $1 and assignment_id = $2`, [ids.student, ids.assignment]))[0].n)).toBe(2);

  const mentor = await apiAs(USERS.mentor);
  const edit = await mentor.ctx.patch(`${SUPA}/rest/v1/submissions?assignment_id=eq.${ids.assignment}`, { headers: { ...mentor.headers, Prefer: "return=representation" }, data: { marks: 1 } });
  expect(edit.ok() ? (await edit.json()).length : 0).toBe(0);
  await mentor.ctx.dispose();
});
