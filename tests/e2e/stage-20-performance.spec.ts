import { test, expect } from "@playwright/test";
import { login, USERS } from "./helpers";

// Stage 20 — performance, load, deployment. Budgets here are for the review laptop talking to Supabase in Mumbai;
// production budgets (p95 < 800 ms) are verified on bom1 staging with k6 (docs/LOAD_TEST.md).
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;

async function timed(fn: () => Promise<unknown>) {
  const s = performance.now();
  await fn();
  return performance.now() - s;
}

test("pages stay within budget and health reports the database as up", async ({ request, page }) => {
  for (const p of ["/", "/login", "/help", "/forgot-password"]) {
    const t = [] as number[];
    for (let i = 0; i < 3; i++) t.push(await timed(async () => expect((await request.get(p)).status()).toBe(200)));
    t.sort((a, b) => a - b);
    expect(t[1], `${p} median`).toBeLessThan(1_000);
  }
  const health = await (await request.get("/api/health")).json();
  expect(health).toMatchObject({ status: "ok", db: "ok", region: "ap-south-1" });

  await login(page, USERS.student);
  const dash = await timed(() => page.goto("/student", { waitUntil: "domcontentloaded" }));
  expect(dash).toBeLessThan(6_000);
  await expect(page.getByTestId("today-panel")).toBeVisible();
});

test("deployed Edge Functions refuse unsigned calls (failure path)", async ({ request }) => {
  for (const f of ["payments-webhook", "proctoring-webhook", "turnitin-webhook", "jobs-reminders", "jobs-dropout-risk"]) {
    const res = await request.post(`${SUPA}/functions/v1/${f}`, { data: {} });
    expect(res.status(), f).toBe(401);
  }
});

test("a burst of 60 simultaneous visitors gets no server errors (failure path)", async ({ request }) => {
  const paths = ["/", "/login", "/help", "/forgot-password", "/sitemap", "/about"];
  const statuses = await Promise.all(Array.from({ length: 60 }, (_, i) => request.get(paths[i % paths.length]).then((r) => r.status())));
  expect(statuses.filter((s) => s >= 500)).toEqual([]);
});
