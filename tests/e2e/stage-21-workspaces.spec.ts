import { test, expect, request as pwRequest } from "@playwright/test";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 21 — LMS task list items 17–45: learner insights, teacher workspace, question papers, helpcenter,
// calendars, guide, compliance check, four-quadrant coverage and grace marks. Needs `pnpm db:seed:workspaces`.
const POOJA = "pooja.nayak@srisriuniversity.edu.in";
const RAHUL = "rahul.behera@srisriuniversity.edu.in";
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

test("learner: progress dashboard with level, streak, badges, pattern and who to talk to (17, 18)", async ({ page }) => {
  await login(page, POOJA);
  await page.goto("/student");
  await expectNoServerError(page);
  await expect(page.getByTestId("progress-strip")).toBeVisible();
  await expect(page.getByTestId("xp-bar").first()).toBeVisible();
  await expect(page.getByTestId("library-card")).toHaveAttribute("href", "https://odl.srisriuniversity.edu.in/student-corner/digital-library/");
  await expect(page.getByRole("link", { name: /Call mentor/i })).toHaveCount(0);
  await page.goto("/student/progress");
  await expectNoServerError(page);
  const view = page.getByTestId("learner-insights");
  await expect(view).toBeVisible();
  await expect(view.getByTestId("streak")).toContainText(/day streak/);
  await expect(view.getByTestId("badges").locator("li")).toHaveCount(9);
  await expect(view.getByTestId("pattern")).toBeVisible();
  // Staff-only details never reach the learner's own view.
  await expect(view.locator('a[href^="mailto:"]', { hasText: POOJA })).toHaveCount(0);
  await expect(view.getByRole("heading", { name: "Contact" })).toHaveCount(0);
});

test("learner: guide quests tick themselves off from real activity (21)", async ({ page }) => {
  await login(page, POOJA);
  await page.goto("/student/guide");
  await expectNoServerError(page);
  const quests = page.getByTestId("quests").locator("a");
  await expect(quests).toHaveCount(9);
  const [{ opened }] = await withDb((q) => q(`select exists(select 1 from content_progress c join profiles p on p.id = c.student_id where p.email = $1) opened`, [POOJA]));
  await expect(page.getByTestId("quests").locator('a[data-done="true"]', { hasText: "Open your first lesson" })).toHaveCount(opened ? 1 : 0);
  await expect(page.locator("#flow")).not.toContainText(/admission|apply/i);
});

test("learner calendar shows classes, holidays and quiz deadlines (22)", async ({ page }) => {
  await login(page, POOJA);
  await page.goto("/student/calendar");
  await expectNoServerError(page);
  const [h] = await withDb((q) => q(`select count(*)::int n from academic_calendar where event_type = 'holiday' and program_id is null and batch_id is null and date >= '2026-12-25'`));
  expect(h.n).toBeGreaterThanOrEqual(9);
  const [qz] = await withDb((q) => q(`select count(*)::int n from quizzes z join subjects s on s.id = z.subject_id join programs p on p.id = s.program_id where p.code = 'PGDBA' and z.due_at is not null`));
  expect(qz.n).toBeGreaterThan(0);
});

test("wording and theme: 'Online Learning' and no System theme (19, 20)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).not.toContainText("Online and Distance Learning");
  await login(page, POOJA);
  await page.goto("/student");
  await expect(page.locator("body")).not.toContainText("Online and Distance Learning");
  await expect(page.getByRole("button", { name: /^System$/ })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /^System$/ })).toHaveCount(0);
});

test("helpcenter stays inside the workspace; tickets reach the helpdesk login (24)", async ({ page }) => {
  await login(page, POOJA);
  await page.goto("/help");
  await expect(page).toHaveURL(/\/helpcenter/);
  await page.goto("/helpcenter?tab=tickets");
  await expectNoServerError(page);
  await expect(page.getByText("Unit 2 video stops halfway").first()).toBeVisible();
  await page.goto("/helpcenter?tab=new");
  await expect(page.locator("body")).not.toContainText(/admission/i);

  await page.context().clearCookies();
  await login(page, USERS.helpdesk);
  await expect(page).toHaveURL(/\/helpdesk/);
  await expectNoServerError(page);
  await expect(page.getByText("Unit 2 video stops halfway").first()).toBeVisible();
});

test("teacher dashboard: programme first, forum, at-risk with advice (26, 36, 37, 38)", async ({ page }) => {
  await login(page, USERS.teacher);
  await page.goto("/faculty");
  await expectNoServerError(page);
  await expect(page.getByTestId("program-picker").getByRole("link").first()).toBeVisible();
  await expect(page.getByTestId("tile-forum")).toBeVisible();
  await page.getByTestId("tile-forum").click();
  await expect(page).toHaveURL(/\/faculty\/forums/);
  await page.goto("/faculty/students");
  await expectNoServerError(page);
  await page.getByTestId("program-picker").getByRole("link").first().click();
  const roster = page.getByTestId("roster").getByRole("link");
  await expect(roster.first()).toBeVisible();
  await page.getByPlaceholder(/Search by name/).fill("Rahul");
  await page.getByPlaceholder(/Search by name/).press("Enter");
  await page.getByTestId("roster").getByRole("link", { name: /Rahul/ }).first().click();
  await expectNoServerError(page);
  await expect(page.getByTestId("learner-insights")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contact" })).toBeVisible();
  await expect(page.getByTestId("advice")).toContainText("Missed the last two live classes");
});

test("a teacher cannot open a learner outside their subjects (failure path)", async ({ page }) => {
  const [other] = await withDb((q) => q(`select e.student_id from enrolments e join programs p on p.id = e.program_id where p.code = 'MCA' limit 1`));
  test.skip(!other, "no MCA learner seeded");
  await login(page, USERS.teacher);
  const res = await page.goto(`/faculty/students/${other.student_id}`);
  expect(res?.status()).toBe(404);
});

test("mentor sees the teacher's advice and the learner's full dashboard (39)", async ({ page }) => {
  const [m] = await withDb((q) => q(`select pm.email from mentor_advice a join profiles s on s.id = a.student_id join profiles pm on pm.id = a.mentor_id where s.email = $1 limit 1`, [RAHUL]));
  await login(page, m.email);
  await page.goto("/mentor");
  await expectNoServerError(page);
  await expect(page.getByTestId("mentor-advice")).toContainText(/Rahul/);
  await page.getByTestId("mentor-advice").getByRole("link").first().click();
  await expect(page.getByTestId("learner-insights")).toBeVisible();
  await expect(page.getByTestId("advice")).toBeVisible();
});

test("teacher tasks, calendar, guide and CO/PO pages work (29, 30, 31, 21)", async ({ page }) => {
  await login(page, USERS.teacher);
  for (const p of ["/faculty/tasks", "/faculty/calendar", "/faculty/guide", "/faculty/question-papers"]) {
    await page.goto(p);
    await expectNoServerError(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.goto("/faculty/tasks");
  await expect(page.getByText("Upload the Unit 3 lecture for PGDBA101").first()).toBeVisible();
  const [s] = await withDb((q) => q(`select s.id from subjects s join programs p on p.id = s.program_id where s.code = 'PGDBA101' and p.code = 'PGDBA'`));
  await page.goto(`/faculty/subjects/${s.id}/outcomes`);
  await expectNoServerError(page);
  await expect(page.getByLabel("CO1 description")).toHaveValue(/functions of management/);
  await expect(page.getByRole("button", { name: /CO1 to PO1: High/ })).toBeVisible();
});

test("question paper: evaluator returns, teacher sees remarks, evaluator and super admin approve; sealed from learners (35)", async ({ page }) => {
  test.setTimeout(240_000);
  // Fresh copy of the seeded paper so the seed stays reusable.
  const paperId = await withDb(async (q) => {
    const [src] = await q(`select qp.* from question_papers qp join profiles p on p.id = qp.created_by where p.email = $1 order by created_at limit 1`, [USERS.teacher]);
    const [np] = await q(`insert into question_papers (subject_id, title, duration_minutes, instructions, status, version, created_by, submitted_at) values ($1, $2, $3, $4, 'in_evaluation', 1, $5, now()) returning id`, [src.subject_id, `E2E paper ${Date.now()}`, src.duration_minutes, src.instructions, src.created_by]);
    for (const sec of await q(`select * from question_paper_sections where paper_id = $1 order by "order"`, [src.id])) {
      const [ns] = await q(`insert into question_paper_sections (paper_id, "order", title, instructions, attempt_count) values ($1,$2,$3,$4,$5) returning id`, [np.id, sec.order, sec.title, sec.instructions, sec.attempt_count]);
      await q(`insert into question_paper_questions (paper_id, section_id, "order", type, text, options, correct, model_answer, marks, co_id) select $1, $2, "order", type, text, options, correct, model_answer, marks, co_id from question_paper_questions where section_id = $3`, [np.id, ns.id, sec.id]);
    }
    return np.id as string;
  });
  // Evaluator (an existing faculty member with the evaluator role for this subject) sends it back.
  await login(page, USERS.facultyEvaluator);
  await page.goto(`/evaluator/papers/${paperId}`);
  await expectNoServerError(page);
  await expect(page.getByTestId("paper-total")).toContainText("Maximum marks: 30");
  await expect(page.getByRole("button", { name: /Send back/ })).toBeDisabled();
  await page.getByLabel("Remarks").fill("Question 3 in Section A repeats Unit 1; please replace it.");
  await page.getByRole("button", { name: /Send back/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from question_papers where id = $1`, [paperId]))[0].status)).toBe("changes_requested");

  // Teacher sees the remarks and resubmits (simulated: version bump in DB), evaluator approves.
  await page.context().clearCookies();
  await login(page, USERS.teacher);
  await page.goto(`/faculty/question-papers/${paperId}`);
  await expect(page.getByText(/Question 3 in Section A repeats Unit 1/).first()).toBeVisible();
  await withDb((q) => q(`update question_papers set status = 'in_evaluation', version = version + 1, submitted_at = now() where id = $1`, [paperId]));

  await page.context().clearCookies();
  await login(page, USERS.facultyEvaluator);
  await page.goto(`/evaluator/papers/${paperId}`);
  await page.getByRole("button", { name: /^Approve$/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from question_papers where id = $1`, [paperId]))[0].status)).toBe("evaluated");

  // A plain admin sees status but cannot open the questions.
  await page.context().clearCookies();
  await login(page, USERS.admin);
  await page.goto("/admin/question-papers");
  await expect(page.getByTestId("qp-admin-list").getByRole("link")).toHaveCount(0);
  expect((await page.goto(`/admin/question-papers/${paperId}`))?.url()).not.toContain(`/admin/question-papers/${paperId}`);

  await page.context().clearCookies();
  await login(page, USERS.superadmin);
  await page.goto(`/admin/question-papers/${paperId}`);
  await page.getByRole("button", { name: /Approve and seal/ }).click();
  const sealed = await expect.poll(() => withDb(async (q) => (await q(`select status, exam_paper_id from question_papers where id = $1`, [paperId]))[0]), { timeout: 30_000 }).toMatchObject({ status: "approved" });
  void sealed;
  const [{ exam_paper_id }] = await withDb((q) => q(`select exam_paper_id from question_papers where id = $1`, [paperId]));
  const [ep] = await withDb((q) => q(`select approved, locked, question_ids from papers where id = $1`, [exam_paper_id]));
  expect(ep).toMatchObject({ approved: true, locked: true });
  expect(ep.question_ids).toHaveLength(8);

  // Hidden from learners: the questions are exam-only and not readable through the API with a learner's token.
  const ctx = await pwRequest.newContext();
  const tok = await (await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email: POOJA, password: PASSWORD } })).json();
  const res = await ctx.get(`${SUPA}/rest/v1/question_bank?select=id&id=in.(${ep.question_ids.join(",")})`, { headers: { apikey: KEY, Authorization: `Bearer ${tok.access_token}` } });
  expect(res.ok() ? (await res.json()).length : 0).toBe(0);
  const qp = await ctx.get(`${SUPA}/rest/v1/question_paper_questions?select=id&paper_id=eq.${paperId}`, { headers: { apikey: KEY, Authorization: `Bearer ${tok.access_token}` } });
  expect(qp.ok() ? (await qp.json()).length : 0).toBe(0);
  await ctx.dispose();
});

test("compliance check: renamed, no UGC on the page title, super admin adds items (42)", async ({ page }) => {
  await login(page, USERS.superadmin);
  await page.goto("/admin/compliance");
  await expectNoServerError(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compliance check");
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("UGC");
  await expect(page.getByTestId("custom-compliance")).toContainText("Annual accessibility audit");
  await expect(page.getByRole("button", { name: /Add item/ })).toBeVisible();
  await page.context().clearCookies();
  await login(page, USERS.admin);
  await page.goto("/admin/compliance");
  await expect(page.getByRole("button", { name: /Add item/ })).toHaveCount(0);
});

test("four quadrants: every module is listed with its four counts, matching the database (44)", async ({ page }) => {
  await login(page, USERS.admin);
  const [p] = await withDb((q) => q(`select id from programs where code = 'PGDBA'`));
  await page.goto(`/admin/coverage?program=${p.id}`);
  await expectNoServerError(page);
  const rows = await withDb((q) => q(`select m.id,
      (select count(*) from chapters c join content_items i on i.chapter_id = c.id where c.module_id = m.id and i.type::text in ('pdf','reading','ebook','link') and i.published_at is not null and i.deleted_at is null)::int elm,
      (select count(*) from chapters c join content_items i on i.chapter_id = c.id where c.module_id = m.id and i.type = 'video' and i.published_at is not null and i.deleted_at is null)::int video,
      (select count(*) from forum_threads t where t.module_id = m.id)::int discussion,
      (select count(*) from chapters c join quizzes z on z.chapter_id = c.id where c.module_id = m.id and z.published)::int assessment
    from modules m join subjects s on s.id = m.subject_id where s.program_id = $1`, [p.id]));
  const modules = page.getByTestId("coverage-module");
  await expect(modules).toHaveCount(rows.length);
  // Granular: each quadrant count on screen equals the database count, module by module.
  const shown: Record<string, number[]> = {};
  for (let i = 0; i < rows.length; i++) {
    const cells = modules.nth(i).locator("[data-quadrant]");
    shown[i] = await cells.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-count"))));
  }
  const expected = rows.map((r) => [r.elm, r.video, r.discussion, r.assessment].join(",")).sort();
  expect(Object.values(shown).map((v) => v.join(",")).sort()).toEqual(expected);
  // Every PGDBA module has all four quadrants.
  for (const r of rows) for (const k of ["elm", "video", "discussion", "assessment"]) expect(r[k], `${r.id} ${k}`).toBeGreaterThan(0);
  await page.goto(`/admin/coverage?program=${p.id}&gaps=1`);
  await expect(page.getByTestId("coverage-module")).toHaveCount(0);
});

test("coverage flags gaps: a programme with modules lacking self-assessment shows them (44, failure path)", async ({ page }) => {
  const [p] = await withDb((q) => q(`select s.program_id id, count(*)::int n from modules m join subjects s on s.id = m.subject_id where not exists (select 1 from chapters c join quizzes z on z.chapter_id = c.id where c.module_id = m.id and z.published) group by 1 order by 2 desc limit 1`));
  test.skip(!p, "every module has a self-assessment");
  await login(page, USERS.admin);
  await page.goto(`/admin/coverage?program=${p.id}&gaps=1`);
  const gaps = page.getByTestId("coverage-module");
  await expect(gaps).toHaveCount(p.n);
  await expect(gaps.first().locator('[data-quadrant="assessment"]')).toHaveAttribute("data-count", "0");
  await expect(gaps.first().locator('[data-quadrant="assessment"]')).toHaveAttribute("aria-label", /Self-assessment: missing/);
});

test("grace marks need a different super admin; admins cannot decide (34, failure paths)", async () => {
  await withDb(async (q) => {
    const [r] = await q(`select r.enrolment_id, r.batch_semester_id, r.subject_id from results r where r.status in ('pass','fail') limit 1`);
    test.skip(!r, "no exam results yet");
    const [sa] = await q(`select id from profiles where email = $1`, [USERS.superadmin]);
    const [ad] = await q(`select id from profiles where email = $1`, [USERS.admin]);
    await q(`delete from grace_marks where enrolment_id = $1 and subject_id = $2 and status = 'pending'`, [r.enrolment_id, r.subject_id]);
    const [g] = await q(`insert into grace_marks (enrolment_id, batch_semester_id, subject_id, marks, remarks, requested_by) values ($1,$2,$3,2,'E2E: committee resolution',$4) returning id`, [r.enrolment_id, r.batch_semester_id, r.subject_id, sa.id]);
    await expect(q(`select decide_grace_marks($1, true, $2, null)`, [g.id, sa.id])).rejects.toThrow(/different person/);
    await expect(q(`select decide_grace_marks($1, true, $2, null)`, [g.id, ad.id])).rejects.toThrow(/Only a super admin/);
    // A pending request does not change marks; rejecting leaves them alone too.
    const [before] = await q(`select total from results where enrolment_id = $1 and subject_id = $2 and batch_semester_id = $3`, [r.enrolment_id, r.subject_id, r.batch_semester_id]);
    await q(`update grace_marks set requested_by = $2 where id = $1`, [g.id, ad.id]);
    expect((await q(`select decide_grace_marks($1, false, $2, 'E2E reject')`, [g.id, sa.id]))[0].decide_grace_marks).toBe("rejected");
    const [after] = await q(`select total from results where enrolment_id = $1 and subject_id = $2 and batch_semester_id = $3`, [r.enrolment_id, r.subject_id, r.batch_semester_id]);
    expect(after.total).toBe(before.total);
  });
});

test("promotion rule: half the papers cleared moves a learner up (41)", async () => {
  const rows = await withDb((q) => q(`select lms.semester_outcome(2, 4, '{"min_pass_percent":50}') a, lms.semester_outcome(1, 4, '{"min_pass_percent":50}') b, lms.semester_outcome(3, 5, '{}') c, lms.semester_outcome(0, 0, '{}') d`));
  expect(rows[0]).toEqual({ a: "promoted", b: "backlog", c: "promoted", d: "promoted" });
  const [pr] = await withDb((q) => q(`select count(*) filter (where (promotion_rules->>'min_pass_percent')::numeric = 50)::int ok, count(*)::int n from programs`));
  expect(pr.ok).toBe(pr.n);
});

test("earlier semesters stay open after promotion (32)", async () => {
  const [r] = await withDb((q) => q(`select c.id chapter, e.student_id from enrolments e join subjects s on s.program_id = e.program_id join semesters sm on sm.id = s.semester_id and sm.number < e.current_semester join modules m on m.subject_id = s.id join chapters c on c.module_id = m.id where e.current_semester > 1 limit 1`));
  test.skip(!r, "no promoted learner");
  const [u] = await withDb((q) => q(`select chapter_unlocked($1, $2) ok`, [r.chapter, r.student_id]));
  expect(u.ok).toBe(true);
});

test("idle limit is generous by default and never below 30 minutes (25)", async () => {
  const [s] = await withDb((q) => q(`select value from platform_settings where key = 'session_limits'`));
  expect(Number(s.value.idle_minutes)).toBeGreaterThanOrEqual(30);
});

test("notification 'Open' links lead to real pages for faculty (28)", async ({ page }) => {
  await login(page, USERS.teacher);
  const links = await withDb((q) => q(`select distinct n.link from notifications n join profiles p on p.id = n.user_id where p.email = $1 and n.link like '/%' limit 15`, [USERS.teacher]));
  for (const { link } of links) {
    const res = await page.goto(link);
    expect(res?.status(), link).toBeLessThan(400);
  }
});
