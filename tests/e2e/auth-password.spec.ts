import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { login, USERS } from "./helpers";

// Learners sign in with login ID (email) + password from the admissions portal; forgot / reset / change password.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const email = `pw.test.${Date.now().toString().slice(-7)}@example.com`;
let userId = "";

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password: "Start@2026", email_confirm: true, user_metadata: { full_name: "Password Tester" } });
  if (error) throw error;
  userId = data.user.id;
  await admin.from("profiles").upsert({ id: userId, email, full_name: "Password Tester", roles: ["student"] }, { onConflict: "id" });
});
test.afterAll(async () => {
  await admin.from("activity_logs").delete().eq("entity_id", email);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

async function signIn(page: import("@playwright/test").Page, password: string) {
  const form = page.locator("form").filter({ has: page.locator('input[name="password"]') });
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.getByRole("checkbox").check();
  await expect(form.getByTestId("captcha")).toHaveAttribute("data-state", "ok", { timeout: 30_000 });
  await form.getByRole("button", { name: /sign in/i }).click();
}

test("forgot password answers the same for any email (no account enumeration)", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: /forgot password/i }).first().click();
  await expect(page).toHaveURL(/\/forgot-password/);
  await page.getByLabel(/Email/).fill("nobody.here@example.com");
  await page.getByRole("checkbox").check();
  await expect(page.getByTestId("captcha")).toHaveAttribute("data-state", "ok", { timeout: 30_000 });
  await page.getByRole("button", { name: /send reset link/i }).click();
  await expect(page.getByRole("status")).toContainText(/If an account exists/);
});

test("a reset link signs the learner in once, sets a new password, and the new password works", async ({ page }) => {
  const { data } = await admin.auth.admin.generateLink({ type: "recovery", email });
  await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=recovery&next=/reset-password`);
  await expect(page.getByRole("heading", { name: /Choose a new password/ })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("abcdefgh");
  await page.getByLabel("Confirm new password").fill("abcdefgh");
  await page.getByRole("button", { name: /Save new password/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: /digit/ })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("Renewed@2026");
  await page.getByLabel("Confirm new password").fill("Renewed@2026");
  await page.getByRole("button", { name: /Save new password/ }).click();
  await expect(page).toHaveURL(/\/login\?reset=1/);
  await expect(page.getByText(/Password updated/)).toBeVisible();
  await signIn(page, "Renewed@2026");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });

  // The same link cannot be used twice.
  await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=recovery&next=/reset-password`);
  await expect(page).toHaveURL(/forgot-password\?error=expired/);
});

test("change password while signed in checks the current password", async ({ page }) => {
  await page.goto("/login");
  await signIn(page, "Renewed@2026");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  await page.goto("/me/security");
  await page.getByLabel("Current password").fill("Wrong@2026");
  await page.getByLabel("New password", { exact: true }).fill("Another@2026");
  await page.getByLabel("Confirm new password").fill("Another@2026");
  await page.getByRole("button", { name: /^Change password/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: /current password is incorrect/i })).toBeVisible();
  await page.getByLabel("Current password").fill("Renewed@2026");
  await page.getByRole("button", { name: /^Change password/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /Password changed/ })).toBeVisible();
});

test("the admission module is archived: public and admin routes are not found", async ({ page, request }) => {
  for (const p of ["/apply", "/apply/MBA", "/apply/status", "/applicant"]) expect((await request.get(p)).status(), p).toBe(404);
  await login(page, USERS.admin);
  const res = await page.goto("/admin/admissions");
  expect(res?.status()).toBe(404);
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: "Admissions", exact: true })).toHaveCount(0);
});
