import { test, expect } from "@playwright/test";
import { expectNoServerError } from "./helpers";

test.describe("Public pages", () => {
  test("landing page shows SSU branding and programmes", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/SSU Online/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Sri Sri University/);
    await expect(page.getByRole("link", { name: /student login/i }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Why SSU Online" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Programmes offered" })).toBeVisible();
    await expectNoServerError(page);
  });

  test("login page has student and staff tabs (email + password) with CAPTCHA and forgot password", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("tab", { name: "Student" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Staff" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Applicant" })).toHaveCount(0);
    await expect(page.locator('input[name="password"]')).toBeVisible();
    await expect(page.getByRole("link", { name: /forgot password/i }).first()).toBeVisible();
    await page.getByRole("tab", { name: "Staff" }).click();
    await expect(page.getByText(/not a robot/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in/i })).toBeDisabled();
  });

  test("protected workspaces redirect to login", async ({ page }) => {
    for (const path of ["/student", "/faculty", "/admin", "/mentor", "/me"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login\?next=/);
    }
  });

  test("health endpoint reports db ok", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.db).toBe("ok");
  });

  test("help, sitemap, privacy, status and verify pages render", async ({ page }) => {
    for (const path of ["/help", "/sitemap", "/privacy", "/server-location", "/status", "/verify", "/forgot-password"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBeLessThan(400);
      await expectNoServerError(page);
    }
  });

  test("certificate verification rejects an unknown token", async ({ page }) => {
    await page.goto("/verify/not-a-real-token");
    await expect(page.getByText(/not a valid|invalid|not found/i).first()).toBeVisible();
  });
});
