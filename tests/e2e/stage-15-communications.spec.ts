import { test, expect, request as pwRequest } from "@playwright/test";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 15 — communications: learners control optional email/SMS; content and profiles cannot be weaponised.
test.describe.configure({ mode: "serial" });

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const tag = `S15 ${Date.now().toString().slice(-6)}`;
let before: { id: string; roles: string[]; mfa_enrolled: boolean; aadhaar_verified: boolean; is_active: boolean; full_name: string; notification_prefs: unknown };

test.beforeAll(async () => {
  before = (await withDb((q) => q(`select id, roles, mfa_enrolled, aadhaar_verified, is_active, full_name, notification_prefs from profiles where email = $1`, [USERS.student])))[0] as typeof before;
});
test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`update profiles set full_name = $2, notification_prefs = $3 where id = $1`, [before.id, before.full_name, JSON.stringify(before.notification_prefs)]);
    await q(`delete from announcements where title like $1`, [`${tag}%`]);
  });
});

test("a learner turns off optional email and SMS; essentials are explained as always-on", async ({ page }) => {
  await login(page, USERS.student);
  await page.goto("/me/notifications");
  await expectNoServerError(page);
  const form = page.getByTestId("notification-prefs");
  await expect(form).toContainText("always sent");
  await form.getByLabel("Email").uncheck();
  await form.getByLabel("SMS").uncheck();
  await form.getByRole("button", { name: "Save preferences" }).click();
  await expect.poll(async () => (await withDb((q) => q(`select notification_prefs from profiles where id = $1`, [before.id])))[0].notification_prefs).toEqual({ email: false, sms: false });
  await page.reload();
  await expect(page.getByTestId("notification-prefs").getByLabel("Email")).not.toBeChecked();
});

test("a signed-in user cannot grant themselves roles, MFA or identity verification (failure path)", async () => {
  const ctx = await pwRequest.newContext();
  const tok = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email: USERS.student, password: PASSWORD } });
  const headers = { apikey: KEY, Authorization: `Bearer ${(await tok.json()).access_token}`, "Content-Type": "application/json", Prefer: "return=representation" };
  const res = await ctx.patch(`${SUPA}/rest/v1/profiles?id=eq.${before.id}`, { headers, data: { roles: ["super_admin"], mfa_enrolled: !before.mfa_enrolled, aadhaar_verified: true, is_active: true, full_name: `${before.full_name} ${tag}` } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const after = (await withDb((q) => q(`select roles, mfa_enrolled, aadhaar_verified, is_active, full_name from profiles where id = $1`, [before.id])))[0];
  expect(after.roles).toEqual(before.roles); // privileged columns unchanged…
  expect(after.mfa_enrolled).toBe(before.mfa_enrolled);
  expect(after.aadhaar_verified).toBe(before.aadhaar_verified);
  expect(after.full_name).toBe(`${before.full_name} ${tag}`); // …personal details still editable
  // And the workspace still treats them as a student.
  const admin = await ctx.get(`${SUPA}/rest/v1/audit_logs?select=id&limit=1`, { headers });
  expect(admin.ok() ? (await admin.json()).length : 0).toBe(0);
  await ctx.dispose();
});

test("markup in an announcement is shown as text, never executed (failure path)", async ({ page }) => {
  await withDb((q) => q(`insert into announcements (title, body, scope, channels, sent_at) values ($1, $2, 'global', '{dashboard}', now())`,
    [`${tag} notice`, `Exam hall update <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> [click](javascript:window.__xss=3)`]));
  await login(page, USERS.student);
  await page.goto("/student/announcements");
  const item = page.locator("li").filter({ hasText: `${tag} notice` });
  await expect(item).toContainText("<img src=x");
  await expect(item.locator("img, script")).toHaveCount(0);
  await expect(item.locator('a[href^="javascript"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});
