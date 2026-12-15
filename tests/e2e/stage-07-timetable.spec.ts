import { test, expect, type Page } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 7 — timetable & live classes: IST-correct edits, clash checks, learner notices, grouped class list.
test.describe.configure({ mode: "serial" });

const tag = `S7 class ${Date.now().toString().slice(-6)}`;
let ctx: { program: string; batch: string; bs: string; subject: string; student: string; session: string; day: string };

/** An IST calendar day `n` days from now, "YYYY-MM-DD". */
const istDay = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + n * 86_400_000));
const ist = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+05:30`).toISOString();

test.beforeAll(async () => {
  ctx = await withDb(async (q) => {
    const [r] = await q(`select e.student_id student, e.batch_id batch, e.program_id program, bs.id bs, s.id subject
        from enrolments e join profiles p on p.id = e.student_id
        join semesters sm on sm.program_id = e.program_id and sm.number = e.current_semester
        join batch_semesters bs on bs.batch_id = e.batch_id and bs.semester_id = sm.id
        join subjects s on s.semester_id = sm.id where p.email = $1 order by s.code limit 1`, [USERS.student]);
    // A quiet early-morning slot three days out, clear of the seeded evening classes.
    let day = 3;
    while ((await q(`select 1 from academic_calendar where event_type = 'holiday' and $1::date between date and coalesce(end_date, date)`, [istDay(day)])).length) day++;
    const [s] = await q(`insert into sessions (batch_semester_id, subject_id, title, starts_at, ends_at, provider, status, join_url)
        values ($1, $2, $3, $4, $5, 'teams', 'scheduled', 'https://teams.example.com/s7') returning id`, [r.bs, r.subject, tag, ist(istDay(day), "07:00"), ist(istDay(day), "08:00")]);
    return { ...r, session: s.id, day: istDay(day) };
  });
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from notifications where type in ('class_rescheduled','class_cancelled') and body like $1`, [`%${tag}%`]);
    await q(`delete from sessions where title = $1`, [tag]);
  });
});

async function openEdit(page: Page) {
  await page.goto(`/admin/timetable?program=${ctx.program}&batch=${ctx.batch}&bs=${ctx.bs}&from=${ctx.day}&to=${ctx.day}`);
  await expectNoServerError(page);
  const row = page.getByRole("row").filter({ hasText: tag });
  await row.getByRole("button", { name: "Edit session" }).click();
  return page.getByRole("dialog");
}

test("admin moves a class by IST time; learners are told and see it in their grouped list", async ({ page }) => {
  await login(page, USERS.admin);
  const dlg = await openEdit(page);
  await expect(dlg.getByLabel("Starts (IST)")).toHaveValue(`${ctx.day}T07:00`); // shown in IST, not the browser's zone
  await dlg.getByLabel("Starts (IST)").fill(`${ctx.day}T07:30`);
  await dlg.getByLabel("Ends (IST)").fill(`${ctx.day}T08:30`);
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Session updated")).toBeVisible();

  const row = await withDb(async (q) => (await q(`select starts_at from sessions where id = $1`, [ctx.session]))[0]);
  expect(new Date(row.starts_at).toISOString()).toBe(ist(ctx.day, "07:30"));
  // Sent just after the response (next/server `after`).
  await expect.poll(async () => (await withDb(async (q) => (await q(`select body from notifications where user_id = $1 and type = 'class_rescheduled' and body like $2`, [ctx.student, `%${tag}%`]))[0]))?.body ?? "", { timeout: 60_000 }).toMatch(/7:30 AM/);

  await page.context().clearCookies();
  await login(page, USERS.student);
  await page.goto(`/student/classes?subject=${ctx.subject}`);
  await expectNoServerError(page);
  await expect(page.getByTestId("subject-filter").locator(`[aria-current="page"][href*="${ctx.subject}"]`)).toBeVisible();
  const mine = page.getByTestId("class-row").filter({ hasText: tag });
  await expect(mine).toContainText("7:30 AM");
  await expect(mine).toContainText("IST");
  await expect(page.locator('[data-testid^="group-"]').first()).toBeVisible();
});

test("a move onto a holiday or onto another class of the batch is refused (failure path)", async ({ page }) => {
  const [busy] = await withDb((q) => q(`select starts_at, ends_at from sessions where batch_semester_id = $1 and id <> $2 and status <> 'cancelled' and starts_at > now() order by starts_at limit 1`, [ctx.bs, ctx.session]));
  const [holiday] = await withDb((q) => q(`select date::text d from academic_calendar where event_type = 'holiday' and date > now()::date order by date limit 1`));
  await login(page, USERS.admin);

  const toLocal = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(" ", "T");
  let dlg = await openEdit(page);
  await dlg.getByLabel("Starts (IST)").fill(toLocal(busy.starts_at));
  await dlg.getByLabel("Ends (IST)").fill(toLocal(busy.ends_at));
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Clash: .*batch busy/)).toBeVisible();

  if (holiday) {
    await page.keyboard.press("Escape");
    dlg = await openEdit(page);
    await dlg.getByLabel("Starts (IST)").fill(`${holiday.d}T07:30`);
    await dlg.getByLabel("Ends (IST)").fill(`${holiday.d}T08:30`);
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Clash: .*holiday/)).toBeVisible();
  }
  const row = await withDb(async (q) => (await q(`select starts_at from sessions where id = $1`, [ctx.session]))[0]);
  expect(new Date(row.starts_at).toISOString()).toBe(ist(ctx.day, "07:30")); // unchanged
});

test("a cancelled class tells learners and shows as cancelled without a Join button (failure path)", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto(`/admin/timetable?program=${ctx.program}&batch=${ctx.batch}&bs=${ctx.bs}&from=${ctx.day}&to=${ctx.day}`);
  const row = page.getByRole("row").filter({ hasText: tag });
  await row.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(/Reason/).fill("Faculty unwell");
  await dlg.getByRole("button", { name: "Cancel sessions" }).click();
  await expect(page.getByText(/1 session\(s\) cancelled/)).toBeVisible();
  await expect.poll(async () => (await withDb(async (q) => (await q(`select body from notifications where user_id = $1 and type = 'class_cancelled' and body like $2`, [ctx.student, `%${tag}%`]))[0]))?.body ?? "", { timeout: 60_000 }).toContain("Faculty unwell");

  await page.context().clearCookies();
  await login(page, USERS.student);
  await page.goto(`/student/classes?subject=${ctx.subject}`);
  const mine = page.getByTestId("class-row").filter({ hasText: tag });
  await expect(mine).toContainText("Cancelled");
  await expect(mine.getByRole("link", { name: /join/i })).toHaveCount(0);
});
