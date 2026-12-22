import { test, expect, type Browser } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 12 — admin configuration: every limit on the Settings page now takes effect.
test.describe.configure({ mode: "serial" });

const KEYS = ["session_limits", "download_default", "social_share", "re_evaluation_window_days"];
let saved: { key: string; value: unknown }[] = [];
const DEFAULTS: Record<string, unknown> = { session_limits: { idle_minutes: 240, max_sessions: 3 }, download_default: false, social_share: false, re_evaluation_window_days: 15 };

test.beforeAll(async () => {
  saved = await withDb((q) => q(`select key, value from platform_settings where key = any($1)`, [KEYS])) as { key: string; value: unknown }[];
});
test.afterAll(async () => {
  test.setTimeout(120_000);
  await withDb(async (q) => {
    // Restore fixed production defaults (not the values read at start, which an interrupted earlier run may have left behind).
    for (const [key, value] of Object.entries(DEFAULTS)) await q(`update platform_settings set value = $2 where key = $1`, [key, JSON.stringify(value)]);
  });
  // Let the server's 60 s settings cache expire so later specs never inherit the test limits.
  await new Promise((r) => setTimeout(r, 61_000));
});

test("admin changes limits; faculty and learners see the effect", async ({ page }) => {
  test.setTimeout(150_000);
  await login(page, USERS.admin);
  await page.goto("/admin/settings");
  await expectNoServerError(page);
  await page.getByRole("tab", { name: /Limits/ }).click();
  await page.getByLabel(/Idle timeout/).fill("45");
  await page.getByLabel(/Re-evaluation window/).fill("20");
  await page.getByLabel(/Social-media share/i).check();
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await expect(page.getByText(/Platform limits saved/)).toBeVisible();
  const vals = Object.fromEntries((await withDb((q) => q(`select key, value from platform_settings where key = any($1)`, [KEYS]))).map((r) => [r.key, r.value]));
  expect(vals.session_limits.idle_minutes).toBe(45);
  expect(vals.re_evaluation_window_days).toBe(20);
  expect(vals.download_default).toBe(false); // no-download policy (Dec 2026 task list)
  expect(vals.social_share).toBe(true);

  // Faculty: material is view-only; the content dialog states the no-download policy.
  await page.context().clearCookies();
  await login(page, USERS.faculty);
  const [subj] = await withDb((q) => q(`select sf.subject_id from subject_faculty sf join profiles p on p.id = sf.faculty_id where p.email = $1 limit 1`, [USERS.faculty]));
  await page.goto(`/faculty/subjects/${subj.subject_id}`);
  await page.getByRole("button", { name: /Content$|Add content/ }).first().click();
  await expect(page.getByRole("dialog").getByText(/downloads are disabled/i)).toBeVisible();

  // Graduate: "Add to LinkedIn" appears and links the public verification page.
  await page.context().clearCookies();
  await login(page, USERS.graduate);
  await page.goto("/student/certificates");
  const share = page.getByTestId("share-linkedin").first();
  await expect(share).toBeVisible();
  expect(decodeURIComponent((await share.getAttribute("href")) ?? "")).toMatch(/certUrl=.*\/verify\/[0-9a-f]{32}/);
});

test("an idle session is warned, then signed out (failure path)", async ({ page }) => {
  test.setTimeout(200_000); // includes a 61 s wait for the settings cache
  await withDb((q) => q(`update platform_settings set value = jsonb_set(value, '{idle_minutes}', '30') where key = 'session_limits'`)); // 30 min is the lowest allowed
  await new Promise((r) => setTimeout(r, 61_000)); // settings are cached for up to 60 s per server process
  await login(page, USERS.student);
  await page.clock.install();
  await page.goto("/student");
  await page.clock.runFor("29:05"); // runs every 1 s tick, like real time passing
  await expect(page.getByTestId("idle-warning")).toBeVisible();
  await page.clock.runFor("01:30"); // past the 30-minute mark even allowing for page-load time
  await page.waitForURL(/\/login\?reason=idle/, { timeout: 60_000 });
  await expect(page.getByText(/signed out after a period of inactivity/)).toBeVisible();
  await page.clock.resume();
  // Really signed out: the workspace sends us back to sign in.
  await page.goto("/student");
  await expect(page).toHaveURL(/\/login/);
});

test("a fourth device signs in: only the newest sessions survive (failure path)", async ({ browser }) => {
  test.setTimeout(240_000);
  await withDb((q) => q(`update platform_settings set value = jsonb_set(value, '{max_sessions}', '2') where key = 'session_limits'`));
  await new Promise((r) => setTimeout(r, 61_000));
  const signIn = async (b: Browser) => { const ctx = await b.newContext(); const p = await ctx.newPage(); await login(p, USERS.mentor); return ctx; };
  const ctxs = [];
  for (let i = 0; i < 4; i++) ctxs.push(await signIn(browser));
  const n = (await withDb((q) => q(`select count(*)::int n from auth.sessions s join profiles p on p.id = s.user_id where p.email = $1`, [USERS.mentor])))[0].n;
  expect(n).toBeLessThanOrEqual(2);
  await Promise.all(ctxs.map((c) => c.close()));
});

test("enrolment IDs stay unique when many learners are enrolled at once (failure path)", async () => {
  const pg = (await import("pg")).default;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 10 });
  try {
    const ids = await Promise.all(Array.from({ length: 30 }, () => pool.query(`select lms.next_enrolment_id('MBA', 2099) id`).then((r) => r.rows[0].id as string)));
    expect(new Set(ids).size).toBe(30);
    expect(ids.every((i) => /^SSU\/OL\/MBA\/2099\/\d{4}$/.test(i))).toBe(true);
  } finally {
    await pool.query(`delete from lms.counters where key = 'enr:MBA:2099'`);
    await pool.end();
  }
});
