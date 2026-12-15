import { chromium } from "@playwright/test";
const b = await chromium.launch();
for (const base of ["http://127.0.0.1:3100"]) {
  const ctx = await b.newContext(); const p = await ctx.newPage();
  try {
    await p.goto(base + "/apply/MBA", { timeout: 30000 });
    await p.getByRole("button", { name: /start application/i }).click();
    await p.waitForTimeout(4000); await p.getByLabel(/full name/i).fill("Test User").catch(()=>{}); await p.getByRole("button",{name:/save details/i}).click().catch(()=>{}); await p.waitForTimeout(3000);
    const err = await p.locator("[role=alert]").first().textContent().catch(() => null);
    const cookies = (await ctx.cookies()).map((c) => `${c.name}${c.secure ? "(secure)" : ""}`);
    console.log(base, "| step heading:", await p.locator("h2").first().textContent(), "| alert:", err, "| cookies:", cookies.join(","));
  } catch (e) { console.log(base, "ERR", e.message.slice(0, 120)); }
  await ctx.close();
}
await b.close();
