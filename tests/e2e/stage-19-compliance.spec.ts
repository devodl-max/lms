import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 19 — compliance section and the UGC demo script: the evidence is real and the demo cannot hit a dead end.
const ROOT = path.join(__dirname, "..", "..");
const matrix = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/web/src/lib/compliance-matrix.json"), "utf8")) as { items: { item: string; status: string; mustComply?: boolean; evidence?: string }[] };

test("the compliance matrix is complete, its evidence files exist, and the admin page shows them", async ({ page }) => {
  expect(matrix.items).toHaveLength(139);
  for (const i of matrix.items.filter((x) => x.mustComply)) expect(["Built", "Integrated-stub"], i.item).toContain(i.status);
  const files = new Set(matrix.items.flatMap((i) => (i.evidence ?? "").split(" · ").filter(Boolean)));
  expect(files.size).toBeGreaterThan(15);
  for (const f of files) expect(fs.existsSync(path.join(ROOT, f)), f).toBe(true);
  const md = fs.readFileSync(path.join(ROOT, "docs/COMPLIANCE_MATRIX.md"), "utf8");
  expect(md).toContain("Evidence (v2 tests)");
  expect(md).toMatch(/Totals:\*\* 139 items/);

  await login(page, USERS.admin);
  await page.goto("/admin/compliance");
  await expectNoServerError(page);
  await expect(page.getByText(/✓ stage-1[0-9]-/).first()).toBeVisible();
});

test("every notification the code sends has a template or its own text (failure path: blank emails)", async () => {
  const src = path.join(ROOT, "apps/web/src");
  const used = new Set<string>();
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return walk(p);
    if (!/\.(ts|tsx)$/.test(e.name) || /\.test\./.test(e.name)) return;
    const s = fs.readFileSync(p, "utf8");
    for (const m of s.matchAll(/templateKey: "([a-z_]+)"/g)) {
      // A call that passes its own fallback title/body is fine without a stored template.
      const ctx = s.slice(m.index!, m.index! + 600);
      if (!/fallback:|titleOverride|bodyOverride/.test(ctx)) used.add(m[1]);
    }
    for (const m of s.matchAll(/notifyUsers\(admin, [^,]+, "([a-z_]+)"[^;]*;/g)) if (!/bodyOverride/.test(m[0])) used.add(m[1]);
  });
  walk(src);
  const have = new Set((await withDb((q) => q(`select key from notification_templates`))).map((r) => r.key as string));
  expect([...used].filter((k) => !have.has(k))).toEqual([]);
});

test("every screen named in the UGC demo script opens (failure path: dead end on inspection day)", async ({ page }) => {
  const script = fs.readFileSync(path.join(ROOT, "docs/UGC_DEMO_SCRIPT.md"), "utf8");
  const routes = [...new Set([...script.matchAll(/`(\/[a-z][a-z0-9/-]*)`/g)].map((m) => m[1]).filter((r) => !r.includes("[")))];
  expect(routes.length).toBeGreaterThan(5);
  await login(page, USERS.admin);
  const broken: string[] = [];
  for (const r of routes) {
    const res = await page.request.get(r, { maxRedirects: 5 });
    if (res.status() >= 400) broken.push(`${r} → ${res.status()}`);
  }
  expect(broken).toEqual([]);
});
