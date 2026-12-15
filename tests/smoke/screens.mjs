// Captures key screens for visual review: node tests/smoke/screens.mjs <outDir>
import { chromium } from "@playwright/test";
const out = process.argv[2] ?? "screens";
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const browser = await chromium.launch();
async function shoot(email, pages, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  if (email) {
    await page.goto(`${BASE}/login?tab=staff`);
    const form = page.locator("form").filter({ has: page.locator('input[name="password"]') });
    await form.locator('input[name="email"]').fill(email);
    await form.locator('input[name="password"]').fill("Ssu@2026!");
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
  }
  for (const [name, path] of pages) {
    await page.goto(BASE + path, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${name}.png`, fullPage: false });
    console.log("shot", name);
  }
  await ctx.close();
}
await shoot(null, [["landing", "/"], ["login", "/login"], ["forgot-password", "/forgot-password"], ["help", "/help"]]);
await shoot("student05@srisriuniversity.edu.in", [["student-dashboard", "/student"], ["student-subjects", "/student/subjects"]]);
await shoot("student05@srisriuniversity.edu.in", [["student-mobile", "/student"]], true);
await shoot("faculty.anjali@srisriuniversity.edu.in", [["faculty-analytics", "/faculty/analytics"]]);
await shoot("admin.olcell@srisriuniversity.edu.in", [["admin-dashboard", "/admin"], ["admin-compliance", "/admin/compliance"]]);
await browser.close();
