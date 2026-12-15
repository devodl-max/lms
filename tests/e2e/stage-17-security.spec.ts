import { test, expect, request as pwRequest } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { USERS, PASSWORD } from "./helpers";
import { withDb } from "./db";

// Stage 17 — security & RLS negative tests through the real API (PostgREST + Storage), plus headers.
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

async function api(email: string) {
  const ctx = await pwRequest.newContext();
  const res = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email, password: PASSWORD } });
  return { ctx, headers: { apikey: KEY, Authorization: `Bearer ${(await res.json()).access_token}` } };
}

test("a learner sees classmates' names but not their contact details; staff contact details are visible", async () => {
  const { ctx, headers } = await api(USERS.student);
  const dir = await ctx.get(`${SUPA}/rest/v1/directory?select=id,full_name,email,mobile,roles`, { headers });
  const rows = (await dir.json()) as { full_name: string; email: string | null; roles: string[] }[];
  const learners = rows.filter((r) => r.roles.includes("student"));
  const staff = rows.filter((r) => r.roles.some((x) => ["faculty", "mentor"].includes(x)));
  expect(learners.length).toBeGreaterThan(1); // classmates are listed (forums, chat, groups)
  expect(learners.filter((r) => r.email && !r.email.startsWith("student05")).length).toBe(0); // …without contact details
  expect(staff.some((r) => r.email)).toBe(true); // faculty / mentor can be contacted
  const raw = await ctx.get(`${SUPA}/rest/v1/profiles?select=id,email,mobile,dob&roles=cs.{student}`, { headers });
  expect(((await raw.json()) as unknown[]).length).toBe(1); // only their own full profile
  await ctx.dispose();
});

test("no role can read or change what it must not — API probe across anon, learner, faculty, mentor, evaluator (failure path)", async () => {
  test.setTimeout(180_000);
  const out = execFileSync(process.execPath, [path.join(__dirname, "..", "..", "scripts", "security-probe.mjs")], { encoding: "utf8" });
  expect(out.trim()).toBe("no leaks");
});

test("responses carry a Content-Security-Policy and the usual hardening headers; forged webhooks are refused (failure path)", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["content-security-policy"]).toMatch(/default-src 'self'/);
  expect(h["content-security-policy"]).toMatch(/object-src 'none'/);
  expect(h["content-security-policy"]).toMatch(/frame-ancestors 'self'/);
  expect(h["strict-transport-security"]).toMatch(/max-age=\d+/);
  expect(h["x-content-type-options"]).toBe("nosniff");
  const forged = await request.post("/api/webhooks/payments", { headers: { "x-razorpay-signature": "forged" }, data: { event: "payment.captured", payload: { payment: { entity: { id: "pay_forged", order_id: "order_forged", amount: 100, status: "captured" } } } } });
  expect(forged.status()).toBe(401);
  const api = await request.get("/api/v1/results");
  expect(api.status()).toBe(401);
  expect((await withDb((q) => q(`select count(*)::int n from payments where payment_id = 'pay_forged'`)))[0].n).toBe(0);
});
