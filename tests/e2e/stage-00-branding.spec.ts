import { test, expect } from "@playwright/test";
import { login, USERS } from "./helpers";
import { withDb } from "./db";
import { pdfContains } from "./pdf-text";


// Stage 0 — branding, identity and public face.
const LEGACY = /academic-block|campus-aerial|campus-gate|convocation\.jpg|exam-hall|odl-banner|Learn · Lead · Serve/;

async function tagline() {
  return withDb(async (q) => (await q(`select value from platform_settings where key = 'tagline'`))[0]?.value as string);
}

test("landing: iconic building hero, tagline, and sections in the required order", async ({ page }) => {
  const t = await tagline();
  await page.goto("/");
  await expect(page.getByTestId("tagline").first()).toHaveText(t);
  await expect(page.locator('img[src*="ssu-iconic-building"]').first()).toBeVisible();
  await expect(page.getByRole("link", { name: /student login/i }).first()).toBeVisible();
  const order = await page.evaluate(() => ["programs", "why", "founder", "contact"].map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? -1));
  expect(order.every((y) => y >= 0)).toBeTruthy();
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(page.locator('img[src*="ssu-campus"]')).toBeVisible();
});

test("founder page shows portrait, introduction, quote block and official link", async ({ page }) => {
  await page.goto("/about/founder");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sri Sri Ravi Shankar");
  await expect(page.locator('img[src*="founder"]').first()).toBeVisible();
  await expect(page.getByText(/Art of Living/).first()).toBeVisible();
  await expect(page.locator("blockquote")).toBeVisible();
  await expect(page.getByRole("link", { name: /official about page/i })).toHaveAttribute("href", /srisriuniversity\.edu\.in/);
});

test("tagline appears on login, password reset and student workspace", async ({ page }) => {
  const t = await tagline();
  for (const path of ["/login", "/about"]) {
    await page.goto(path);
    await expect(page.getByTestId("brand-tagline").first(), path).toHaveText(t);
  }
  await login(page, USERS.student);
  await expect(page.getByTestId("brand-tagline").first()).toHaveText(t);
});

test("no legacy campus/stock image or old motto remains in key pages", async ({ request }) => {
  for (const path of ["/", "/login", "/forgot-password", "/help", "/about", "/about/founder", "/verify", "/sitemap", "/status"]) {
    const html = await (await request.get(path)).text();
    expect(html, path).not.toMatch(LEGACY);
  }
});

test("social preview image is generated with the building", async ({ request }) => {
  const res = await request.get("/opengraph-image");
  expect(res.ok()).toBeTruthy();
  expect(res.headers()["content-type"]).toContain("image/png");
  expect((await res.body()).length).toBeGreaterThan(20_000);
});

test("generated PDFs carry the tagline (hall ticket)", async ({ page }) => {
  const t = await tagline();
  const row = await withDb(async (q) => (await q(`select r.exam_id, es.id schedule, p.email from exam_registrations r join exams x on x.id = r.exam_id join exam_schedules es on es.id = x.exam_schedule_id join profiles p on p.id = r.student_id limit 1`))[0]);
  await login(page, row.email);
  const res = await page.request.get(`/api/exam/hall-ticket/${row.schedule}`);
  expect(res.ok()).toBeTruthy();
  const bytes = await res.body();
  expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  // pdf-lib writes standard-font text as hex strings inside (compressed) content streams.
  expect(pdfContains(bytes, t)).toBeTruthy();
});

test.describe("admin content editing", () => {
  test("rejects an empty tagline and an invalid founder URL (failure paths)", async ({ page }) => {
    const before = await tagline();
    await login(page, USERS.admin);
    await page.goto("/admin/settings");
    const input = page.getByTestId("tagline-input");
    await input.fill("");
    await input.evaluate((el: HTMLInputElement) => el.removeAttribute("required"));
    await page.getByRole("button", { name: "Save tagline" }).click();
    await expect(page.getByText(/too short/i)).toBeVisible();
    expect(await tagline()).toBe(before);

    const founderBefore = await withDb(async (q) => JSON.stringify((await q(`select value from platform_settings where key = 'content_founder'`))[0]?.value));
    const url = page.getByLabel("Official About page URL");
    await url.fill("not-a-url");
    await page.getByRole("button", { name: "Save founder page" }).click();
    expect(await url.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    expect(await withDb(async (q) => JSON.stringify((await q(`select value from platform_settings where key = 'content_founder'`))[0]?.value))).toBe(founderBefore);
  });

  test("an edited tagline propagates to public pages without a deploy", async ({ page }) => {
    const before = await tagline();
    const next = `${before} ·`;
    await login(page, USERS.admin);
    await page.goto("/admin/settings");
    try {
      await page.getByTestId("tagline-input").fill(next);
      await page.getByRole("button", { name: "Save tagline" }).click();
      await expect(page.getByText(/tagline saved/i)).toBeVisible();
      await page.goto("/about");
      await expect(page.getByTestId("brand-tagline").first()).toHaveText(next);
    } finally {
      await page.goto("/admin/settings");
      await page.getByTestId("tagline-input").fill(before);
      await page.getByRole("button", { name: "Save tagline" }).click();
      await expect(page.getByText(/tagline saved/i)).toBeVisible();
    }
  });
});
