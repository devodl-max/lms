import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Admin analytics: overall progress of each learner per programme, matching the database.
test("admin sees each learner's progress per programme, and the numbers match the database", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/analytics?program=PGDBA");
  await expectNoServerError(page);
  await expect(page.getByTestId("analytics-summary")).toContainText("Active learners");
  const row = page.getByRole("row").filter({ hasText: "Arjun Patnaik" });
  await expect(row).toBeVisible();

  const expected = await withDb(async (q) => (await q(`
    with items as (select ci.id from content_items ci join chapters c on c.id = ci.chapter_id join modules m on m.id = c.module_id join subjects s on s.id = m.subject_id join semesters sm on sm.id = s.semester_id
                   join programs p on p.id = s.program_id where p.code = 'PGDBA' and sm.number = 1 and ci.published_at is not null and ci.deleted_at is null)
    select round(100.0 * (select count(*) from content_progress cp join profiles pr on pr.id = cp.student_id where pr.email = 'arjun.sem1@srisriuniversity.edu.in' and cp.completed and cp.content_item_id in (select id from items)) / (select count(*) from items), 1) pct`))[0].pct);
  await expect(row.getByTestId("semester-completion")).toHaveText(`${Number(expected)}%`);

  await page.goto("/admin/analytics?program=PGDBA&sort=risk");
  await expect(page.getByRole("row").nth(1)).toContainText(/Deepak Sahoo|high|medium/);
  const csv = await page.request.get("/api/admin/analytics?program=PGDBA");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("arjun");
});

test("learners cannot open admin analytics (failure path)", async ({ page, request }) => {
  await login(page, USERS.student);
  await page.goto("/admin/analytics");
  await expect(page).not.toHaveURL(/\/admin\/analytics/);
  const res = await page.request.get("/api/admin/analytics?program=MBA");
  expect(res.status()).toBe(403);
  expect((await request.get("/api/admin/analytics?program=MBA")).status()).toBe(403);
});
