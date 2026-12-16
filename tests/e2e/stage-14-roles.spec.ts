import { test, expect, request as pwRequest } from "@playwright/test";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 14 — mentor, evaluator, proctor: each role does its job, and only its job.
test.describe.configure({ mode: "serial" });

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const tag = `S14 ${Date.now().toString().slice(-6)}`;
let ids: { student: string; bs: string; schedule: string; exam: string; attempt: string; subject: string };

async function tokenFor(email: string) {
  const ctx = await pwRequest.newContext();
  const res = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email, password: PASSWORD } });
  return { ctx, headers: { apikey: KEY, Authorization: `Bearer ${(await res.json()).access_token}`, "Content-Type": "application/json", Prefer: "return=representation" } };
}

test.beforeAll(async () => {
  ids = await withDb(async (q) => {
    const [st] = await q(`select e.student_id, bs.id bs from enrolments e join profiles p on p.id = e.student_id
        join semesters sm on sm.program_id = e.program_id and sm.number = e.current_semester
        join batch_semesters bs on bs.batch_id = e.batch_id and bs.semester_id = sm.id where p.email = $1`, [USERS.student]);
    const [paper] = await q(`select e.paper_id, e.subject_id from exams e join exam_schedules es on es.id = e.exam_schedule_id where es.name like 'Term-End%MBA Semester 1%' and e.paper_id is not null limit 1`);
    // Use a subject of the learner's current semester so the result row exists for it.
    const [subj] = await q(`select s.id from subjects s join batch_semesters bs on bs.semester_id = s.semester_id where bs.id = $1 order by s.code limit 1`, [st.bs]);
    const [sch] = await q(`insert into exam_schedules (batch_semester_id, name, type) values ($1, $2, 'term_end') returning id`, [st.bs, `${tag} schedule`]);
    const [ex] = await q(`insert into exams (enabled, exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, paper_id, paper_ids, proctoring_config, max_marks, pass_marks, grace_minutes)
        values (true, $1, $2, now() - interval '5 minutes', now() + interval '85 minutes', 60, $3, array[$3]::uuid[], '{"ai_monitoring": false}'::jsonb, 100, 40, 5) returning id`, [sch.id, subj.id, paper.paper_id]);
    const [a] = await q(`insert into exam_attempts (exam_id, student_id, status, started_at, paper_id, answers, flags, identity_check)
        values ($1, $2, 'in_progress', now(), $3, '{}'::jsonb, '[]'::jsonb, '{"passed": true}'::jsonb) returning id`, [ex.id, st.student_id, paper.paper_id]);
    await q(`insert into proctoring_sessions (exam_attempt_id, retention_until) values ($1, now() + interval '30 days')`, [a.id]);
    return { student: st.student_id, bs: st.bs, schedule: sch.id, exam: ex.id, attempt: a.id, subject: subj.id };
  });
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from evaluations where exam_attempt_id = $1`, [ids.attempt]);
    await q(`delete from proctoring_sessions where exam_attempt_id = $1`, [ids.attempt]);
    await q(`delete from exam_attempts where id = $1`, [ids.attempt]);
    await q(`delete from exams where id = $1`, [ids.exam]);
    await q(`delete from exam_schedules where id = $1`, [ids.schedule]);
    await q(`delete from mentor_interactions where note like $1`, [`${tag}%`]);
  });
});

test("proctor terminates with a reason; the script is not marked and the result is withheld", async ({ page }) => {
  await login(page, USERS.proctor);
  await page.goto(`/proctor/attempts/${ids.attempt}`);
  await expectNoServerError(page);
  await page.getByRole("button", { name: "Terminate" }).first().click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("button", { name: "Terminate" })).toBeDisabled(); // a reason is required
  await dlg.getByLabel("Reason").fill("Second person visible in frame for over two minutes despite warning.");
  await dlg.getByRole("button", { name: "Terminate" }).click();
  await expect(page.getByText(/terminated/).first()).toBeVisible();

  const a = await withDb(async (q) => (await q(`select status, flags from exam_attempts where id = $1`, [ids.attempt]))[0]);
  expect(a.status).toBe("terminated");
  expect(a.flags.some((f: { type: string }) => f.type === "terminated")).toBe(true);
  expect((await withDb((q) => q(`select count(*)::int n from evaluations where exam_attempt_id = $1`, [ids.attempt])))[0].n).toBe(0);
  // Results preview (rolled back): this subject is withheld, not graded.
  const status = await withDb(async (q) => {
    await q("begin");
    try {
      await q(`select process_results($1, false)`, [ids.bs]);
      return (await q(`select r.status from results r join enrolments e on e.id = r.enrolment_id where e.student_id = $1 and r.batch_semester_id = $2 and r.subject_id = $3`, [ids.student, ids.bs, ids.subject]))[0]?.status;
    } finally { await q("rollback"); }
  });
  expect(status).toBe("withheld");
});

test("mentor logs an interaction in IST for an assigned learner only", async ({ page }) => {
  await login(page, USERS.mentor);
  await page.goto("/mentor/interactions");
  await expectNoServerError(page);
  const learner = page.getByLabel("Learner");
  const value = await learner.locator("option").nth(1).getAttribute("value");
  await learner.selectOption(value!);
  await page.getByLabel("When").fill("2026-10-05T10:30");
  await page.getByLabel("Note").fill(`${tag} called about overdue assignment`);
  await page.getByRole("button", { name: /log|save/i }).last().click();
  await expect(page.getByText("Interaction logged.")).toBeVisible();
  const row = await withDb(async (q) => (await q(`select occurred_at, student_id from mentor_interactions where note like $1`, [`${tag}%`]))[0]);
  expect(new Date(row.occurred_at).toISOString()).toBe("2026-10-05T05:00:00.000Z"); // 10:30 IST
  expect(row.student_id).toBe(value);
});

test("roles cannot reach past their job over the API or by URL (failure path)", async ({ page }) => {
  // Proctor: no direct writes to attempts (actions go through the server).
  const pr = await tokenFor(USERS.proctor);
  const edit = await pr.ctx.patch(`${SUPA}/rest/v1/exam_attempts?id=eq.${ids.attempt}`, { headers: pr.headers, data: { auto_score: 99, status: "submitted" } });
  expect(edit.ok() ? (await edit.json()).length : 0).toBe(0);
  await pr.ctx.dispose();
  // Mentor: cannot delete learners' quiz attempts.
  const [qa] = await withDb((q) => q(`select id from quiz_attempts where submitted_at is not null limit 1`));
  const me = await tokenFor(USERS.mentor);
  const del = await me.ctx.delete(`${SUPA}/rest/v1/quiz_attempts?id=eq.${qa.id}`, { headers: me.headers });
  expect(del.ok() ? (await del.json()).length : 0).toBe(0);
  expect((await withDb((q) => q(`select count(*)::int n from quiz_attempts where id = $1`, [qa.id])))[0].n).toBe(1);
  await me.ctx.dispose();
  // Evaluator: a script assigned to someone else is not shown.
  const [other] = await withDb((q) => q(`select ev.id from evaluations ev join profiles p on p.id = ev.evaluator_id where p.email <> $1 limit 1`, [USERS.evaluator]));
  if (other) {
    await login(page, USERS.evaluator);
    await page.goto(`/evaluator/scripts/${other.id}`);
    await expect(page).toHaveURL(/\/evaluator\/scripts$/);
  }
});
