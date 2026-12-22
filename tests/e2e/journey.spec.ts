import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";

// Role journeys through the real UI against seeded data (pnpm db:seed).

test.describe("Student learning journey", () => {
  test("dashboard → subject four quadrants → chapter player → quiz", async ({ page }) => {
    await login(page, USERS.student);
    await expect(page).toHaveURL(/\/student$/);
    await expectNoServerError(page);

    await page.goto("/student/subjects");
    const firstSubject = page.locator('a[href^="/student/subjects/"]').first();
    await expect(firstSubject).toBeVisible();
    await firstSubject.click();
    await expect(page).toHaveURL(/\/student\/subjects\/[0-9a-f-]{36}$/);
    for (const quadrant of [/video lectures/i, /Electronic Learning Material/i, /self-assessment/i, /discussion/i]) {
      await expect(page.getByText(quadrant).first()).toBeVisible();
    }

    const chapter = page.locator('a[href*="/chapters/"]').first();
    await chapter.click();
    await expect(page).toHaveURL(/\/chapters\/[0-9a-f-]{36}$/);
    await expect(page.locator("video, iframe").first()).toBeAttached();
    await expectNoServerError(page);
  });

  test("calendar, certificates, support and feedback pages work", async ({ page }) => {
    await login(page, USERS.student);
    for (const path of ["/student/calendar", "/student/certificates", "/helpcenter", "/student/feedback", "/student/announcements", "/student/fees", "/student/progress", "/student/guide"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoServerError(page);
    }
  });

  test("raising a support ticket", async ({ page }) => {
    await login(page, USERS.student);
    // The old support page now sends learners to the Helpcenter inside their own workspace.
    await page.goto("/student/support");
    await expect(page).toHaveURL(/\/helpcenter/);
    await page.goto("/helpcenter?tab=new");
    const subject = `E2E ticket ${Date.now()}`;
    await page.locator('input[name="subject"]').fill(subject);
    await page.locator('textarea[name="body"]').fill("The video in chapter one buffers on my phone.");
    await page.getByRole("button", { name: /send ticket/i }).click();
    await expect(page).toHaveURL(/\/helpcenter\/[0-9a-f-]{36}\?created=1/);
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  });
});

test.describe("Graduate certificate", () => {
  test("graduate sees degree certificate and it verifies publicly", async ({ page }) => {
    await login(page, USERS.graduate);
    await page.goto("/student/certificates");
    await expect(page.getByText(/degree certificate/i).first()).toBeVisible();
    const verify = page.getByRole("link", { name: /verify/i }).filter({ hasNot: page.getByText(/open verifier/i) }).first();
    const href = await verify.getAttribute("href");
    expect(href).toMatch(/\/verify\/[0-9a-f]+/);
    await page.goto(new URL(href!, page.url()).pathname);
    await expect(page.getByText(/valid/i).first()).toBeVisible();
  });
});

test.describe("Staff workspaces", () => {
  test("admin compliance matrix shows every checklist section", async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto("/admin/compliance");
    await expect(page.getByText(/must-comply/i)).toBeVisible();
    await expect(page.locator('tbody tr:not([data-testid="custom-compliance"] tr)')).toHaveCount(139);
    await expectNoServerError(page);
  });

  test("faculty analytics shows learner speed and at-risk panels", async ({ page }) => {
    await login(page, USERS.faculty);
    await page.goto("/faculty/analytics");
    await expect(page.getByText(/learner speed/i)).toBeVisible();
    await expect(page.getByText(/at-risk learners/i)).toBeVisible();
    await expectNoServerError(page);
  });

  test("mentor, evaluator and proctor land on their dashboards", async ({ page }) => {
    for (const [email, path] of [[USERS.mentor, "/mentor"], [USERS.evaluator, "/evaluator"], [USERS.proctor, "/proctor"]] as const) {
      await page.context().clearCookies();
      await login(page, email);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expectNoServerError(page);
    }
  });

  test("a student cannot open the admin workspace", async ({ page }) => {
    await login(page, USERS.student);
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin$/);
  });
});
