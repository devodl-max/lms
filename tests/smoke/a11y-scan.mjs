// Review aid: run axe-core (WCAG 2.1 A/AA) on key pages per role and print serious/critical violations.
//   node tests/smoke/a11y-scan.mjs
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PAGES = {
  public: ["/", "/login", "/forgot-password", "/about", "/help", "/sitemap", "/verify"],
  "student05@srisriuniversity.edu.in": ["/student", "/student/subjects", "/student/classes", "/student/results", "/student/fees", "/me/notifications"],
  "faculty.anjali@srisriuniversity.edu.in": ["/faculty", "/faculty/questions"],
  "admin.olcell@srisriuniversity.edu.in": ["/admin", "/admin/admissions", "/admin/settings"],
};

const THEMES = (process.env.THEMES ?? "light,dark").split(",");
const browser = await chromium.launch();
const summary = {};
for (const theme of THEMES) for (const [who, paths] of Object.entries(PAGES)) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((t) => { try { localStorage.setItem("ssu-theme", t); } catch {} }, theme);
  const page = await ctx.newPage();
  if (who !== "public") {
    await page.goto(`${BASE}/login?tab=staff`);
    const form = page.locator("form").filter({ has: page.locator('input[name="password"]') });
    await form.locator('input[name="email"]').fill(who);
    await form.locator('input[name="password"]').fill("Ssu@2026!");
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
  }
  for (const p of paths) {
    await page.goto(BASE + p, { waitUntil: "load" });
    await page.waitForTimeout(800);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    for (const v of bad) {
      const key = `${v.id} (${v.impact})`;
      (summary[key] ??= { help: v.help, pages: new Set(), samples: [] }).pages.add(`${theme}:${p}`);
      if (summary[key].samples.length < 3) summary[key].samples.push(v.nodes[0]?.target?.join(" ") + "  ::  " + (v.nodes[0]?.failureSummary ?? "").split("\n").slice(1, 2).join(" ").trim());
    }
    console.log(`${theme.padEnd(5)} ${p.padEnd(24)} ${bad.length ? bad.map((v) => v.id).join(", ") : "ok"}`);
  }
  await ctx.close();
}
await browser.close();
console.log("\n=== summary ===");
for (const [k, v] of Object.entries(summary)) console.log(`${k}: ${v.help}\n  pages: ${[...v.pages].join(" ")}\n  ${v.samples.join("\n  ")}`);
