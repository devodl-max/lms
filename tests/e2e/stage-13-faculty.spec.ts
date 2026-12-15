import { test, expect, request as pwRequest } from "@playwright/test";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 13 — faculty workspace: at-risk learners are actually identified; faculty stay inside their subjects.
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

async function tokenFor(email: string) {
  const ctx = await pwRequest.newContext();
  const res = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email, password: PASSWORD } });
  return { ctx, headers: { apikey: KEY, Authorization: `Bearer ${(await res.json()).access_token}`, "Content-Type": "application/json" } };
}

test("the faculty dashboard lists at-risk learners with reasons, matching the risk model", async ({ page }) => {
  await login(page, USERS.faculty);
  await page.goto("/faculty");
  await expectNoServerError(page);
  const rows = page.getByTestId("risk-row");
  await expect(rows.first()).toBeVisible();
  await expect(page.getByText(/\d+ of \d+ learners need attention/)).toBeVisible();
  // The first listed learner really is medium/high risk, and the reasons shown are the model's reasons.
  const name = (await rows.first().locator(".font-semibold").textContent())!.trim();
  const r = await withDb(async (q) => (await q(`select dropout_risk(id) r from profiles where full_name = $1 limit 1`, [name]))[0].r);
  expect(["medium", "high"]).toContain(r.level);
  await expect(rows.first()).toContainText(String(r.score));
  if (r.reasons.length) await expect(rows.first()).toContainText(r.reasons[0]);

  await page.goto("/faculty/analytics");
  await expectNoServerError(page);
});

test("risk profiles are staff-only: a learner cannot read a classmate's (failure path)", async () => {
  const [other] = await withDb((q) => q(`select e.student_id from enrolments e join profiles p on p.id = e.student_id where p.email <> $1 and e.status = 'ACTIVE' limit 1`, [USERS.student]));
  const { ctx, headers } = await tokenFor(USERS.student);
  const one = await ctx.post(`${SUPA}/rest/v1/rpc/dropout_risk`, { headers, data: { p_student_id: other.student_id } });
  expect(one.status()).toBeGreaterThanOrEqual(400);
  const many = await ctx.post(`${SUPA}/rest/v1/rpc/dropout_risk_many`, { headers, data: { p_student_ids: [other.student_id] } });
  expect(many.ok() ? (await many.json()).length : 0).toBe(0);
  await ctx.dispose();
});

test("a faculty member cannot open or change a subject they do not teach (failure path)", async ({ page }) => {
  const [foreign] = await withDb((q) => q(`select s.id, (select c.id from chapters c join modules m on m.id = c.module_id where m.subject_id = s.id limit 1) chapter
      from subjects s where s.id not in (select sf.subject_id from subject_faculty sf join profiles p on p.id = sf.faculty_id where p.email = $1)
        and exists (select 1 from modules m where m.subject_id = s.id) limit 1`, [USERS.faculty]));
  await login(page, USERS.faculty);
  const res = await page.goto(`/faculty/subjects/${foreign.id}`);
  expect(res?.status()).toBe(404);

  const { ctx, headers } = await tokenFor(USERS.faculty);
  const ins = await ctx.post(`${SUPA}/rest/v1/content_items`, { headers, data: { chapter_id: foreign.chapter, type: "reading", title: "Intrusion", order: 99 } });
  expect(ins.status()).toBeGreaterThanOrEqual(400);
  expect((await withDb((q) => q(`select count(*)::int n from content_items where title = 'Intrusion'`)))[0].n).toBe(0);
  await ctx.dispose();
});
