import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { login, USERS } from "./helpers";

// Stage 16 — help, site map, accessibility, PWA, dark mode.
test.describe.configure({ mode: "serial" });

async function seriousViolations(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const theme of ["light", "dark"] as const) {
  test(`key pages meet WCAG 2.1 AA (axe, no serious issues) — ${theme} theme`, async ({ page, context }) => {
    test.setTimeout(180_000);
    await context.addInitScript((t) => { try { localStorage.setItem("ssu-theme", t); } catch { /* ignore */ } }, theme);
    for (const p of ["/", "/login", "/help", "/sitemap"]) {
      await page.goto(p);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      expect(await seriousViolations(page), `${theme} ${p}`).toEqual([]);
    }
    await login(page, USERS.student);
    for (const p of ["/student", "/student/subjects", "/student/results", "/me/notifications"]) {
      await page.goto(p);
      expect(await seriousViolations(page), `${theme} ${p}`).toEqual([]);
    }
  });
}

test("the theme switch is remembered and applied before paint", async ({ page }) => {
  await page.goto("/help");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light"); // default
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/about");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("keyboard users can skip straight to the content (failure path: no mouse)", async ({ page }) => {
  await login(page, USERS.student);
  await page.goto("/student");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("#main")).toBeFocused();
});

test("offline: personal pages are never served from cache; the offline page explains (failure path)", async ({ page, context }) => {
  test.setTimeout(120_000);
  await login(page, USERS.student);
  await page.goto("/student/results");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // now controlled by the service worker
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto("/student/results").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
  await expect(page.getByText("Semester")).toHaveCount(0); // no cached results
  await page.goto("/help").catch(() => undefined);
  await expect(page.getByRole("heading").first()).toBeVisible(); // public help is available offline
  await context.setOffline(false);
});
