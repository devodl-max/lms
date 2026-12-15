import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 5 — student dashboard: semester position, today, due next, progress.
test.describe.configure({ mode: "serial" });

const tag = `S5-${Date.now().toString().slice(-6)}`;
let ctx: { bs: string; subject: string; start: string; end: string; sem: number } | null = null;

test.beforeAll(async () => {
  ctx = await withDb(async (q) => (await q(
    `select bs.id bs, s.id subject, bs.start_date::text start, bs.end_date::text "end", e.current_semester sem
       from enrolments e join profiles p on p.id = e.student_id
       join semesters sm on sm.program_id = e.program_id and sm.number = e.current_semester
       join batch_semesters bs on bs.batch_id = e.batch_id and bs.semester_id = sm.id
       join subjects s on s.semester_id = sm.id
      where p.email = $1 order by s.code limit 1`, [USERS.student]))[0] ?? null);
});

test.afterAll(async () => {
  await withDb((q) => q(`delete from sessions where title like $1`, [`${tag}%`]));
});

async function addSession(title: string, startOffsetMin: number, minutes = 60) {
  await withDb((q) => q(
    `insert into sessions (batch_semester_id, subject_id, title, starts_at, ends_at, join_url, provider, status)
     values ($1, $2, $3, now() + make_interval(mins => $4), now() + make_interval(mins => $4 + $5), 'https://teams.example.com/l/meetup/' || $3, 'teams', 'scheduled')`,
    [ctx!.bs, ctx!.subject, title, startOffsetMin, minutes]));
}

test("dashboard answers: which semester, what is on today, what is due, how far along", async ({ page }) => {
  expect(ctx, "student05 must have a current batch-semester").not.toBeNull();
  await addSession(`${tag} Live now`, -5);
  await login(page, USERS.student);
  await page.goto("/student");
  await expectNoServerError(page);

  const panel = page.getByTestId("today-panel");
  await expect(panel).toBeVisible();
  // Semester position, computed from the batch-semester dates.
  const sem = panel.getByTestId("semester-progress");
  await expect(sem).toContainText(`Semester ${ctx!.sem}`);
  const days = (Date.now() - new Date(ctx!.start).getTime()) / 86_400_000;
  if (days >= 0 && Date.now() < new Date(ctx!.end).getTime()) {
    await expect(sem).toContainText(`Week ${Math.floor(days / 7) + 1} of`);
    await expect(sem.getByRole("progressbar")).toBeVisible();
  }
  // Today: the live class is the focus and can be joined.
  const today = panel.getByTestId("today-next-class");
  await expect(today).toContainText("Today");
  await expect(today.getByRole("link", { name: /join now/i })).toHaveAttribute("href", /teams\.example\.com/);
  // Due next: overdue work is flagged and listed first.
  const dueList = page.getByTestId("due-list");
  const overdue = await withDb(async (q) => (await q(
    `select count(*)::int n from assignments a join subjects s on s.id = a.subject_id
      where s.semester_id = (select sm.id from semesters sm join enrolments e on e.program_id = sm.program_id and sm.number = e.current_semester join profiles p on p.id = e.student_id where p.email = $1 limit 1)
        and a.due_at < now() and not exists (select 1 from submissions x join profiles p on p.id = x.student_id where x.assignment_id = a.id and p.email = $1)`, [USERS.student]))[0].n);
  if (overdue > 0) {
    await expect(panel.getByTestId("today-due")).toContainText(`${overdue} overdue`);
    await expect(dueList.locator("a").first()).toContainText(/Overdue by/);
  }
  // Classes beyond today are capped; the rest are one tap away.
  expect(await page.getByTestId("class-row").count()).toBeLessThanOrEqual(12);
  await expect(page.getByRole("heading", { name: "Progress by subject" })).toBeVisible();

  // Phone width + low-bandwidth: no sideways scroll, decorative hero image dropped, panel still first.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => { document.documentElement.dataset.lowbw = "1"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await expect(page.locator("img.decorative").first()).toBeHidden();
  await expect(panel).toBeInViewport({ ratio: 0.1 });
});

test("a class that has not opened yet shows a countdown, not a Join link (failure path)", async ({ page }) => {
  await addSession(`${tag} Later today`, 180);
  await login(page, USERS.student);
  await page.goto("/student");
  const row = page.getByTestId("class-row").filter({ hasText: `${tag} Later today` });
  await expect(row).toBeVisible();
  await expect(row).toContainText(/Opens in/);
  await expect(row.getByRole("link", { name: /join now/i })).toHaveCount(0);
});

test("a graduate gets a read-only dashboard without join or submit actions (failure path)", async ({ page }) => {
  await login(page, USERS.graduate);
  await page.goto("/student");
  await expectNoServerError(page);
  await expect(page.getByText(/Alumni access|Read-only access/)).toBeVisible();
  await expect(page.getByRole("link", { name: /join now/i })).toHaveCount(0);
  // Student routes are not reachable for staff-only areas.
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin$/);
});
