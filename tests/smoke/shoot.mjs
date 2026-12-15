// Review aid: sign in as a user and capture pages.
//   node tests/smoke/shoot.mjs <outDir> <email> <width> <path> [path...]
import { chromium } from "@playwright/test";

const [out, email, width, ...paths] = process.argv.slice(2);
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(width), height: Number(width) < 600 ? 780 : 900 }, deviceScaleFactor: Number(width) < 600 ? 2 : 1 });
const page = await ctx.newPage();
await page.goto(`${BASE}/login?tab=staff`);
const form = page.locator("form").filter({ has: page.locator('input[name="password"]') });
await form.locator('input[name="email"]').fill(email);
await form.locator('input[name="password"]').fill("Ssu@2026!");
await form.getByRole("checkbox").check();
await form.getByRole("button", { name: /sign in/i }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
for (const p of paths) {
  const t = Date.now();
  await page.goto(BASE + p, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const ms = Date.now() - t;
  const name = `${email.split("@")[0]}-${width}-${p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "root"}`;
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  console.log(`${name}.png  ${ms}ms${overflow ? "  HORIZONTAL OVERFLOW" : ""}`);
}
await browser.close();
