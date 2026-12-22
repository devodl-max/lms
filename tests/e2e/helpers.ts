import { expect, type Page } from "@playwright/test";

export const PASSWORD = process.env.E2E_PASSWORD ?? "Ssu@2026!";
export const USERS = {
  superadmin: "superadmin@srisriuniversity.edu.in",
  admin: "admin.olcell@srisriuniversity.edu.in",
  student: process.env.E2E_STUDENT ?? "student05@srisriuniversity.edu.in",
  graduate: "student39@srisriuniversity.edu.in",
  faculty: "faculty.anjali@srisriuniversity.edu.in",
  mentor: "mentor.suresh@srisriuniversity.edu.in",
  evaluator: "evaluator.meera@srisriuniversity.edu.in",
  proctor: "proctor.ravi@srisriuniversity.edu.in",
  helpdesk: "helpdesk@srisriuniversity.edu.in",
  teacher: "odl.testteacher@srisriuniversity.edu.in",
  facultyEvaluator: "faculty.debasish@srisriuniversity.edu.in",
};

/** Signs in through the Staff tab (email + password + the built-in proof-of-work CAPTCHA). Seeded accounts are pre-marked MFA-enrolled. */
export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login?tab=staff");
  const form = page.locator("form").filter({ has: page.locator('input[name="password"]') });
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.getByRole("checkbox").check();
  await expect(form.getByTestId("captcha")).toHaveAttribute("data-state", "ok", { timeout: 30_000 });
  await form.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
}

export async function expectNoServerError(page: Page) {
  await expect(page.locator("text=Something went wrong")).toHaveCount(0);
  await expect(page.locator("text=Application error")).toHaveCount(0);
}
