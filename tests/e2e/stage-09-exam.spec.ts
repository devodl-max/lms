import { test, expect, request as pwRequest } from "@playwright/test";
import pg from "pg";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 9 — exam engine & proctoring: proctored happy path, tamper-proof attempts, and concurrency stress.
test.describe.configure({ mode: "serial" });
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const tag = `S9 ${Date.now().toString().slice(-6)}`;
let ids: { student: string; schedule: string; exam: string; exam2: string; attempt2: string };

test.beforeAll(async () => {
  ids = await withDb(async (q) => {
    const [st] = await q(`select e.student_id, bs.id bs from enrolments e join profiles p on p.id = e.student_id
        join semesters sm on sm.program_id = e.program_id and sm.number = e.current_semester
        join batch_semesters bs on bs.batch_id = e.batch_id and bs.semester_id = sm.id where p.email = $1`, [USERS.student]);
    const [paper] = await q(`select e.paper_id, e.subject_id, e.max_marks, e.pass_marks from exams e join exam_schedules es on es.id = e.exam_schedule_id where es.name like 'Term-End%MBA Semester 1%' and e.paper_id is not null limit 1`);
    const [sch] = await q(`insert into exam_schedules (batch_semester_id, name, type) values ($1, $2, 'term_end') returning id`, [st.bs, `${tag} schedule`]);
    const mk = async (startOffsetMin: number) => (await q(`insert into exams (enabled, exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, paper_id, paper_ids, proctoring_config, max_marks, pass_marks, grace_minutes)
        values (true, $1, $2, now() + make_interval(mins => $3), now() + make_interval(mins => $3 + 90), 60, $4, array[$4]::uuid[], '{"ai_monitoring": false, "tab_switch_limit": 50}'::jsonb, $5, $6, 5) returning id`,
        [sch.id, paper.subject_id, startOffsetMin, paper.paper_id, paper.max_marks ?? 100, paper.pass_marks ?? 40]))[0].id as string;
    const exam = await mk(-2), exam2 = await mk(-2);
    await q(`insert into exam_registrations (exam_id, student_id, hall_ticket_no) values ($1, $3, $4), ($2, $3, $4)`, [exam, exam2, st.student_id, `HT/S9/${tag.slice(3)}`]);
    // Exam 2: an attempt already in progress, used for the tamper and stress tests.
    const [a2] = await q(`insert into exam_attempts (exam_id, student_id, status, started_at, paper_id, answers, flags, identity_check)
        values ($1, $2, 'in_progress', now(), $3, '{}'::jsonb, '[{"id":"seed","type":"tab_switch","severity":"medium","source":"client"}]'::jsonb, '{"passed": true}'::jsonb) returning id`, [exam2, st.student_id, paper.paper_id]);
    await q(`insert into proctoring_sessions (exam_attempt_id, retention_until) values ($1, now() + interval '30 days')`, [a2.id]);
    return { student: st.student_id, schedule: sch.id, exam, exam2, attempt2: a2.id };
  });
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from evaluations where exam_attempt_id in (select id from exam_attempts where exam_id = any($1))`, [[ids.exam, ids.exam2]]).catch(() => undefined);
    await q(`delete from proctoring_sessions where exam_attempt_id in (select id from exam_attempts where exam_id = any($1))`, [[ids.exam, ids.exam2]]);
    await q(`delete from exam_attempts where exam_id = any($1)`, [[ids.exam, ids.exam2]]);
    await q(`delete from exam_registrations where exam_id = any($1)`, [[ids.exam, ids.exam2]]);
    await q(`delete from exams where exam_schedule_id = $1`, [ids.schedule]);
    await q(`delete from exam_schedules where id = $1`, [ids.schedule]);
    await q(`delete from lms.counters where key like 'ht:S9-%'`);
  });
});

async function studentApi() {
  const ctx = await pwRequest.newContext();
  const res = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email: USERS.student, password: PASSWORD } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { ctx, headers: { apikey: KEY, Authorization: `Bearer ${(await res.json()).access_token}`, "Content-Type": "application/json" } };
}

test("learner passes the proctored checks, writes the exam and submits; it is auto-graded once", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, USERS.student);
  await page.goto(`/exam/${ids.exam}/checks`);
  await expectNoServerError(page);
  await page.getByRole("button", { name: /Allow camera & microphone/ }).click();
  await expect(page.getByRole("button", { name: /Camera & mic allowed/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /Capture photo/ }).click();
  await page.getByRole("button", { name: /Verify identity/ }).click();
  await expect(page.getByRole("button", { name: /^Continue/ })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: /^Continue/ }).click();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /Start exam/ }).click();
  await page.waitForURL(/\/room/, { timeout: 30_000 });

  const firstChoice = page.getByRole("radio").first();
  if (await firstChoice.count()) await firstChoice.click();
  await page.getByRole("button", { name: /Submit exam/ }).first().click();
  await page.getByRole("button", { name: /Submit now/ }).click();
  await page.waitForURL(/\/done/, { timeout: 60_000 });

  const att = await withDb(async (q) => (await q(`select status, submitted_at, auto_score, identity_check, device_info from exam_attempts where exam_id = $1 and student_id = $2`, [ids.exam, ids.student]))[0]);
  expect(att.status).toBe("submitted");
  expect(att.submitted_at).not.toBeNull();
  expect(att.auto_score).not.toBeNull();
  expect(att.identity_check?.verified_at).toBeTruthy();
  expect(att.device_info?.consent_at).toBeTruthy();
});

test("a learner cannot tamper with a live attempt over the API, nor write after time (failure path)", async () => {
  const { ctx, headers } = await studentApi();
  const url = `${SUPA}/rest/v1/exam_attempts?id=eq.${ids.attempt2}`;
  const before = await withDb(async (q) => (await q(`select started_at, flags, auto_score, paper_id from exam_attempts where id = $1`, [ids.attempt2]))[0]);
  const res = await ctx.patch(url, { headers: { ...headers, Prefer: "return=representation" }, data: { answers: { q1: "mine" }, auto_score: 100, flags: [], started_at: new Date(Date.now() + 3_600_000).toISOString(), status: "submitted", identity_check: { passed: true, verified_at: "now" } } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const after = await withDb(async (q) => (await q(`select started_at, flags, auto_score, paper_id, status, answers from exam_attempts where id = $1`, [ids.attempt2]))[0]);
  expect(after.answers).toEqual({ q1: "mine" }); // the learner's own work is saved…
  expect(after.auto_score).toBe(before.auto_score); // …nothing else moves
  expect(after.flags).toEqual(before.flags);
  expect(new Date(after.started_at).getTime()).toBe(new Date(before.started_at).getTime());
  expect(after.status).toBe("in_progress");

  // Time over: the attempt began 3 hours ago on a 60-minute paper.
  await withDb((q) => q(`update exam_attempts set started_at = now() - interval '3 hours' where id = $1`, [ids.attempt2]));
  const late = await ctx.patch(url, { headers, data: { answers: { q1: "too late" } } });
  expect(late.status()).toBeGreaterThanOrEqual(400);
  expect(await late.text()).toMatch(/Time is over/);
  await withDb((q) => q(`update exam_attempts set started_at = now() where id = $1`, [ids.attempt2]));
  await ctx.dispose();
});

test("concurrency stress: no lost flags, one submit winner, unique hall tickets, autosave under load (failure path)", async () => {
  test.setTimeout(120_000);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 10 }); // session pooler allows 15 clients
  try {
    const flagsBefore = (await pool.query(`select jsonb_array_length(flags) n from exam_attempts where id = $1`, [ids.attempt2])).rows[0].n as number;
    // 60 proctoring events at once (tab switches, AI flags…) — every one must be kept.
    await Promise.all(Array.from({ length: 60 }, (_, i) => pool.query(`select append_exam_flag($1, $2::jsonb)`, [ids.attempt2, JSON.stringify({ id: `stress-${i}`, type: "tab_switch", severity: "low", source: "client" })])));
    const flags = (await pool.query(`select jsonb_array_length(flags) n, (select jsonb_array_length(flags) from proctoring_sessions where exam_attempt_id = $1) ps from exam_attempts where id = $1`, [ids.attempt2])).rows[0];
    expect(flags.n).toBe(flagsBefore + 60);
    expect(flags.ps).toBe(60);

    // 200 autosaves (the DB guard runs on every write): all succeed in reasonable time.
    const { ctx, headers } = await studentApi();
    const t0 = Date.now();
    // Waves of 40 simultaneous writes to the same row (worst case for row locks); one machine cannot open 200 sockets at once.
    const saves: number[] = [];
    for (let w = 0; w < 5; w++) saves.push(...(await Promise.all(Array.from({ length: 40 }, (_, i) => ctx.patch(`${SUPA}/rest/v1/exam_attempts?id=eq.${ids.attempt2}`, { headers, data: { answers: { q1: `save ${w * 40 + i}` }, last_saved_at: new Date().toISOString() } }).then((r) => r.status())))));
    const ms = Date.now() - t0;
    expect(saves.filter((s) => s >= 300)).toEqual([]);
    console.log(`200 concurrent autosaves in ${ms} ms`);
    expect(ms).toBeLessThan(60_000);
    await ctx.dispose();

    // Manual submit, auto-submit and proctor terminate racing: exactly one wins.
    const claims = await Promise.all([
      ...Array.from({ length: 8 }, () => pool.query(`select claim_exam_submit($1, 'submitted', 'manual') ok`, [ids.attempt2])),
      ...Array.from({ length: 4 }, () => pool.query(`select claim_exam_submit($1, 'terminated', 'terminated') ok`, [ids.attempt2])),
    ]);
    expect(claims.filter((r) => r.rows[0].ok)).toHaveLength(1);

    // 40 learners registering in the same second get 40 different hall-ticket numbers.
    const prefix = `S9-${tag.slice(3)}/`;
    const nos = await Promise.all(Array.from({ length: 40 }, () => pool.query(`select next_hall_ticket_no($1) n`, [prefix]).then((r) => r.rows[0].n as string)));
    expect(new Set(nos).size).toBe(40);
  } finally {
    await pool.end();
  }
});
