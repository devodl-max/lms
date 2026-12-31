import { test, expect } from "@playwright/test";
import path from "node:path";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// SSU's own proctoring (ADAPTER_PROCTORING=inapp) end to end with Chrome's fake camera, microphone and screen:
// laptop/browser check, entire-screen share, AI models loaded, face match (the fake camera has no face, so the
// government-ID path runs), "proctor's decision is final" acknowledgement, then the exam room where the in-browser AI
// raises a no-face flag with camera + screen evidence, and a normal submit.
test.describe.configure({ mode: "serial" });
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--auto-select-desktop-capture-source=Entire screen", "--enable-usermedia-screen-capturing"] },
});
test.skip(({ browserName }) => browserName !== "chromium", "Chrome/Edge only");
test.skip(() => (process.env.ADAPTER_PROCTORING ?? "").toLowerCase() !== "inapp", "needs ADAPTER_PROCTORING=inapp on the server");

const tag = `PI ${Date.now().toString().slice(-6)}`;
let ids: { student: string; schedule: string; exam: string; paper: string };

test.beforeAll(async () => {
  ids = await withDb(async (q) => {
    const [st] = await q(`select e.student_id, bs.id bs, sm.id sem from enrolments e join profiles p on p.id = e.student_id
        join semesters sm on sm.program_id = e.program_id and sm.number = e.current_semester
        join batch_semesters bs on bs.batch_id = e.batch_id and bs.semester_id = sm.id where p.email = $1 limit 1`, [USERS.student]);
    const [subj] = await q(`select s.id from subjects s where s.semester_id = $1 and exists (select 1 from question_bank b where b.subject_id = s.id and b.type = 'mcq' and b.deleted_at is null) order by s.code limit 1`, [st.sem]);
    const qs = await q(`select id from question_bank where subject_id = $1 and type = 'mcq' and deleted_at is null order by id limit 5`, [subj.id]);
    const [paper] = await q(`insert into papers (subject_id, title, question_ids, total_marks, approved, locked) values ($1, $2, $3::uuid[], 5, true, true) returning id`, [subj.id, `${tag} paper`, qs.map((r) => r.id)]);
    const [sch] = await q(`insert into exam_schedules (batch_semester_id, name, type) values ($1, $2, 'term_end') returning id`, [st.bs, `${tag} schedule`]);
    const [ex] = await q(`insert into exams (enabled, exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, paper_id, paper_ids, proctoring_config, max_marks, pass_marks, grace_minutes)
        values (true, $1, $2, now() - interval '2 minutes', now() + interval '88 minutes', 60, $3, array[$3]::uuid[], '{"tab_switch_limit": 50}'::jsonb, 5, 2, 5) returning id`, [sch.id, subj.id, paper.id]);
    await q(`insert into exam_registrations (exam_id, student_id, hall_ticket_no) values ($1, $2, $3)`, [ex.id, st.student_id, `HT/PI/${tag.slice(3)}`]);
    return { student: st.student_id, schedule: sch.id, exam: ex.id, paper: paper.id };
  });
});

test.afterAll(async () => {
  if (!ids) return;
  // Evidence files written by this test.
  const objs = await withDb((q) => q(`select o.name from storage.objects o join exam_attempts a on o.name like a.id::text || '/%' where o.bucket_id = 'exam-media' and a.exam_id = $1`, [ids.exam]));
  if (objs.length && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
    await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/exam-media`, { method: "DELETE", headers: { apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: objs.map((o) => o.name) }) }).catch(() => undefined);
  }
  await withDb(async (q) => {
    await q(`delete from evaluations where exam_attempt_id in (select id from exam_attempts where exam_id = $1)`, [ids.exam]).catch(() => undefined);
    await q(`delete from proctoring_sessions where exam_attempt_id in (select id from exam_attempts where exam_id = $1)`, [ids.exam]);
    await q(`delete from exam_attempts where exam_id = $1`, [ids.exam]);
    await q(`delete from exam_registrations where exam_id = $1`, [ids.exam]);
    await q(`delete from exams where id = $1`, [ids.exam]);
    await q(`delete from exam_schedules where id = $1`, [ids.schedule]);
    await q(`delete from papers where id = $1`, [ids.paper]);
    await q(`delete from lms.counters where key like 'ht:PI-%'`).catch(() => undefined);
  });
});

test("in-app proctoring: checks, government-ID fallback, AI flag with evidence, submit", async ({ page }) => {
  test.setTimeout(420_000);
  await login(page, USERS.student);
  await page.goto(`/exam/${ids.exam}/checks`);
  await expectNoServerError(page);

  // Step 1: device, camera + mic, entire screen, single monitor, AI models.
  await page.getByRole("button", { name: /Allow camera & microphone/ }).click();
  await expect(page.getByRole("button", { name: /Camera & mic allowed/ })).toBeVisible({ timeout: 45_000 });
  await page.getByRole("button", { name: /Share entire screen/ }).click();
  await expect(page.getByRole("button", { name: /Entire screen shared/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Laptop or desktop with Chrome or Edge")).toBeVisible();
  await expect(page.getByText(/Running on the (graphics chip|processor)/)).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: /^Continue/ }).click();

  // Step 2: the fake camera shows no face and the student has no photo on record -> government ID + acknowledgement.
  await page.getByRole("button", { name: /Capture photo/ }).click();
  await page.getByRole("button", { name: /Verify identity/ }).click();
  await expect(page.getByText("Your photo could not be matched with the photo on our records.")).toBeVisible({ timeout: 120_000 });
  const cont = page.getByRole("button", { name: /^Continue/ });
  await expect(cont).toBeDisabled();
  await page.locator('input[type="file"]').setInputFiles(path.join(__dirname, "fixtures", "test-id.jpg"));
  await expect(page.getByText("ID document uploaded")).toBeVisible({ timeout: 20_000 });
  await expect(cont).toBeDisabled();
  await page.getByRole("checkbox", { name: /proctor.s decision is final and binding/ }).click();
  await cont.click();

  // Step 3: rules and consent.
  for (const cb of await page.getByRole("checkbox").all()) await cb.click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByText("Government ID uploaded · proctor will verify")).toBeVisible();
  await page.getByRole("button", { name: /Start exam/ }).click();

  // Exam room: AI running; no face in the fake camera -> no_face flag with camera and screen evidence.
  const toast = page.locator("[data-sonner-toast][data-type=error]").first();
  await Promise.race([page.waitForURL(/\/room$/, { timeout: 30_000 }), toast.waitFor({ timeout: 30_000 }).then(async () => { if (!/\/room$/.test(page.url())) throw new Error(`Start failed: ${await toast.innerText()}`); })]);
  await page.waitForURL(/\/room$/, { timeout: 30_000 });
  await expect(page.getByText("AI proctoring active")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/We cannot see your face/)).toBeVisible({ timeout: 60_000 });

  const attempt = await withDb(async (q) => (await q(`select id, identity_check, flags, device_info from exam_attempts where exam_id = $1 and student_id = $2`, [ids.exam, ids.student]))[0]);
  expect(attempt.identity_check.passed).toBe(false);
  expect(attempt.identity_check.method).toBe("browser");
  expect(attempt.identity_check.id_ref).toMatch(/identity-id/);
  expect(attempt.identity_check.review_ack_at).toBeTruthy();
  expect(attempt.device_info.screenShare).toBe("monitor");
  const flags = attempt.flags as { type: string; source?: string; meta?: { evidence?: string[] } }[];
  expect(flags.find((f) => f.type === "identity_failed")?.meta?.evidence?.[0]).toMatch(/identity-id/);
  await expect.poll(async () => {
    const r = await withDb((q) => q(`select flags from exam_attempts where id = $1`, [attempt.id]));
    const f = (r[0]!.flags as { type: string; source?: string; meta?: { evidence?: string[] } }[]).find((x) => x.type === "no_face");
    return f ? `${f.source}:${(f.meta?.evidence ?? []).map((e) => e.replace(/^.*-/, "")).join(",")}` : "none";
  }, { timeout: 20_000 }).toBe("ai:camera.jpg,screen.jpg");
  const stored = await withDb((q) => q(`select count(*)::int n from storage.objects where bucket_id = 'exam-media' and name like $1`, [`${attempt.id}/evidence/%`]));
  expect(stored[0]!.n).toBeGreaterThanOrEqual(2);

  // Answer one question and submit.
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: /Submit exam/ }).last().click();
  await page.getByRole("button", { name: /Submit now/ }).click();
  const t0 = Date.now();
  await page.waitForURL(/\/done$/, { timeout: 120_000 });
  console.log(`submit took ${Math.round((Date.now() - t0) / 1000)} s`);
});
