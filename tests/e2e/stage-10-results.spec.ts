import { test, expect, request as pwRequest } from "@playwright/test";
import { login, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 10 — evaluation, moderation, results: re-evaluation reaches the published result; publishing waits for marking.
test.describe.configure({ mode: "serial" });

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const STUDENT = "student35@srisriuniversity.edu.in";
type Snap = { result: Record<string, unknown>; sem: Record<string, unknown>; enr: Record<string, unknown>; ev: Record<string, unknown>; publishedAt: string; bs: string; ev2: string | null };
let s: Snap;
let ids: { result: string; ev: string; faculty: string; subjectCode: string };

test.beforeAll(async () => {
  ids = await withDb(async (q) => {
    // A failed subject (below the pass mark by a few marks) whose script has a moderated evaluation.
    const [r] = await q(`select r.id result, ev.id ev, sub.code, (select p.email from subject_faculty sf join profiles p on p.id = sf.faculty_id where sf.subject_id = r.subject_id limit 1) faculty
        from results r join enrolments en on en.id = r.enrolment_id join profiles pr on pr.id = en.student_id join subjects sub on sub.id = r.subject_id
        join exams ex on ex.subject_id = r.subject_id join exam_schedules es on es.id = ex.exam_schedule_id and es.batch_semester_id = r.batch_semester_id
        join exam_attempts ea on ea.exam_id = ex.id and ea.student_id = en.student_id join evaluations ev on ev.exam_attempt_id = ea.id
        where pr.email = $1 and r.published and r.status = 'fail' and ev.status = 'moderated' order by r.total desc limit 1`, [STUDENT]);
    return { result: r.result, ev: r.ev, faculty: r.faculty, subjectCode: r.code };
  });
  s = await withDb(async (q) => {
    const [result] = await q(`select * from results where id = $1`, [ids.result]);
    const [sem] = await q(`select * from semester_results where enrolment_id = $1 and batch_semester_id = $2`, [result.enrolment_id, result.batch_semester_id]);
    const [enr] = await q(`select id, cgpa, credits_earned from enrolments where id = $1`, [result.enrolment_id]);
    const [ev] = await q(`select * from evaluations where id = $1`, [ids.ev]);
    const [bs] = await q(`select results_published_at from batch_semesters where id = $1`, [result.batch_semester_id]);
    // A second failed subject for the "window closed" check.
    const [ev2] = await q(`select ev.id from results r join exams ex on ex.subject_id = r.subject_id join exam_attempts ea on ea.exam_id = ex.id
        join enrolments en on en.id = r.enrolment_id and en.student_id = ea.student_id join evaluations ev on ev.exam_attempt_id = ea.id
        where r.enrolment_id = $1 and r.batch_semester_id = $2 and r.status = 'fail' and r.id <> $3 limit 1`, [result.enrolment_id, result.batch_semester_id, ids.result]);
    // Re-open a re-evaluation window for this semester (published yesterday).
    await q(`update batch_semesters set results_published_at = now() - interval '1 day' where id = $1`, [result.batch_semester_id]);
    return { result, sem, enr, ev, publishedAt: bs.results_published_at, bs: result.batch_semester_id, ev2: ev2?.id ?? null };
  });
});

test.afterAll(async () => {
  await withDb(async (q) => {
    const r = s.result, sm = s.sem, ev = s.ev;
    await q(`update results set external_marks = $2, total = $3, grade = $4, grade_points = $5, status = $6 where id = $1`, [r.id, r.external_marks, r.total, r.grade, r.grade_points, r.status]);
    await q(`update semester_results set sgpa = $2, credits_earned = $3, backlogs = $4 where id = $1`, [sm.id, sm.sgpa, sm.credits_earned, sm.backlogs]);
    await q(`update enrolments set cgpa = $2, credits_earned = $3 where id = $1`, [s.enr.id, s.enr.cgpa, s.enr.credits_earned]);
    await q(`update evaluations set status = $2, moderated_total = $3, moderated_by = $4, re_evaluation_request = $5 where id = $1`, [ev.id, ev.status, ev.moderated_total, ev.moderated_by, ev.re_evaluation_request]);
    if (s.ev2) await q(`update evaluations set status = 'moderated', re_evaluation_request = null where id = $1 and status = 're_evaluation'`, [s.ev2]);
    await q(`update batch_semesters set results_published_at = $2 where id = $1`, [s.bs, s.publishedAt]);
    await q(`delete from evaluations where marks ->> 'tag' = 's10'`);
  });
});

test("re-evaluation: learner requests, faculty raises the marks, the published result, SGPA and CGPA follow", async ({ page }) => {
  test.setTimeout(150_000);
  await login(page, STUDENT);
  await page.goto("/student/results");
  await expectNoServerError(page);
  const row = page.getByRole("row").filter({ hasText: ids.subjectCode });
  await row.getByText("Request re-evaluation").click();
  await row.getByLabel("Reason for re-evaluation").fill("I believe question 3 was not fully marked; please review my script.");
  await row.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("reeval-msg")).toContainText("Re-evaluation requested");
  expect((await withDb((q) => q(`select status from evaluations where id = $1`, [ids.ev])))[0].status).toBe("re_evaluation");

  await page.context().clearCookies();
  await login(page, ids.faculty);
  await page.goto("/faculty/evaluation");
  await page.getByRole("tab", { name: /Re-evaluation/i }).click();
  await page.getByRole("button", { name: /Resolve/ }).first().click();
  const dlg = page.getByRole("dialog");
  const newExternal = Number(s.result.external_marks) + (40 - Number(s.result.total)) + 2; // lifts the subject past 40
  await dlg.getByLabel(/Moderated total/).fill(String(newExternal));
  await dlg.getByLabel("Moderation note").fill("Q3 under-marked; corrected.");
  await dlg.getByRole("button", { name: /Save moderation/ }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: /^Moderated$/ })).toBeVisible();

  const after = await withDb(async (q) => ({
    r: (await q(`select total, status, external_marks from results where id = $1`, [ids.result]))[0],
    sm: (await q(`select sgpa, credits_earned, backlogs from semester_results where id = $1`, [s.sem.id]))[0],
    e: (await q(`select cgpa, credits_earned from enrolments where id = $1`, [s.enr.id]))[0],
  }));
  expect(Number(after.r.external_marks)).toBe(newExternal);
  expect(after.r.status).toBe("pass");
  expect(Number(after.sm.backlogs)).toBe(Number(s.sem.backlogs) - 1);
  expect(Number(after.sm.credits_earned)).toBeGreaterThan(Number(s.sem.credits_earned));
  expect(Number(after.sm.sgpa)).toBeGreaterThan(Number(s.sem.sgpa));
  expect(Number(after.e.credits_earned)).toBeGreaterThan(Number(s.enr.credits_earned));

  await page.context().clearCookies();
  await login(page, STUDENT);
  await page.goto("/student/results");
  await expect(page.getByRole("row").filter({ hasText: ids.subjectCode })).toContainText("Re-evaluated");
});

test("one request per subject, and none after the window closes (failure path)", async ({ page }) => {
  await login(page, STUDENT);
  // The reviewed subject offers no new request.
  await page.goto("/student/results");
  await expect(page.getByRole("row").filter({ hasText: ids.subjectCode }).getByText("Request re-evaluation")).toHaveCount(0);
  // Window closed: published 30 days ago.
  await withDb((q) => q(`update batch_semesters set results_published_at = now() - interval '30 days' where id = $1`, [s.bs]));
  await page.reload();
  if (s.ev2) await expect(page.getByText("Window closed").first()).toBeVisible();
  await expect(page.getByText("Request re-evaluation")).toHaveCount(0);
});

test("publishing is blocked while scripts are unmarked, and evaluations cannot be edited over the API (failure path)", async ({ page }) => {
  // A script still with the evaluator.
  const [att] = await withDb((q) => q(`select ev.exam_attempt_id from evaluations ev where ev.id = $1`, [ids.ev]));
  await withDb((q) => q(`insert into evaluations (exam_attempt_id, status, marks) values ($1, 'assigned', '{"tag":"s10"}'::jsonb)`, [att.exam_attempt_id]));
  const bsInfo = (await withDb((q) => q(`select b.program_id, x.batch_id from batch_semesters x join batches b on b.id = x.batch_id where x.id = $1`, [s.bs])))[0];
  await login(page, "admin.olcell@srisriuniversity.edu.in");
  await page.goto(`/admin/results?program=${bsInfo.program_id}&batch=${bsInfo.batch_id}&bs=${s.bs}`);
  await expectNoServerError(page);
  await expect(page.getByTestId("pending-scripts")).toContainText("still being evaluated");
  await expect(page.getByRole("button", { name: /Publish results/ })).toBeDisabled();
  // The database refuses too, whatever the caller.
  const err = await withDb(async (q) => q(`select process_results($1, true)`, [s.bs]).then(() => "", (e: Error) => e.message));
  expect(err).toMatch(/still being evaluated/);

  const ctx = await pwRequest.newContext();
  const tok = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email: ids.faculty, password: PASSWORD } });
  const headers = { apikey: KEY, Authorization: `Bearer ${(await tok.json()).access_token}`, "Content-Type": "application/json", Prefer: "return=representation" };
  const edit = await ctx.patch(`${SUPA}/rest/v1/evaluations?id=eq.${ids.ev}`, { headers, data: { moderated_total: 100, status: "moderated" } });
  expect(edit.ok() ? (await edit.json()).length : 0).toBe(0);
  await ctx.dispose();
});
