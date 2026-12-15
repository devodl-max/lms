// Prints the auth cookie header of a signed-in demo user (for k6: STUDENT_COOKIE="$(node tests/smoke/session-cookie.mjs)").
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const email = process.argv[2] ?? "student05@srisriuniversity.edu.in";
const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage();
await p.goto(`${BASE}/login?tab=staff`);
const f = p.locator("form").filter({ has: p.locator('input[name="password"]') });
await f.locator('input[name="email"]').fill(email); await f.locator('input[name="password"]').fill("Ssu@2026!");
await f.getByRole("checkbox").check(); await f.getByRole("button", { name: /sign in/i }).click();
await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
const cookies = (await ctx.cookies()).filter((c) => c.name.startsWith("sb-"));
process.stdout.write(cookies.map((c) => `${c.name}=${c.value}`).join("; "));
await b.close();
