import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 11 — degree, certificates, alumni: reissue / revoke with a public verification trail; one valid certificate per kind.
test.describe.configure({ mode: "serial" });

let orig: { degree: { id: string; token: string }; provisional: { id: string; token: string }; enrolment: string; student: string };
const startedAt = new Date().toISOString();

test.beforeAll(async () => {
  orig = await withDb(async (q) => {
    const rows = await q(`select c.id, c.type, c.qr_token, e.id enrolment, p.full_name from certificates c join enrolments e on e.id = c.enrolment_id join profiles p on p.id = e.student_id
        where p.email = $1 and c.type in ('degree','provisional') and c.valid`, [USERS.graduate]);
    const d = rows.find((r) => r.type === "degree")!, pv = rows.find((r) => r.type === "provisional")!;
    return { degree: { id: d.id, token: d.qr_token }, provisional: { id: pv.id, token: pv.qr_token }, enrolment: d.enrolment, student: d.full_name };
  });
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`update certificates set replaced_by = null where id = any($1)`, [[orig.degree.id, orig.provisional.id]]);
    await q(`delete from certificates where enrolment_id = $1 and issued_at >= $2`, [orig.enrolment, startedAt]);
    await q(`update certificates set valid = true, revoked_at = null, revoked_reason = null where id = any($1)`, [[orig.degree.id, orig.provisional.id]]);
  });
});

test("admin reissues a degree certificate after a correction; the old QR shows revoked, the new one verifies", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/results/degrees?status=GRADUATED");
  await expectNoServerError(page);
  const row = page.getByRole("row").filter({ hasText: orig.student });
  await expect(row.getByRole("button", { name: "Check" })).toHaveCount(0); // the no-op button is gone
  await row.getByTestId("cert-degree").getByRole("button", { name: "Reissue" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Reason").fill("Name corrected per affidavit");
  await dlg.getByRole("button", { name: "Reissue" }).click();
  await expect(page.getByText(/certificate reissued/)).toBeVisible({ timeout: 30_000 });

  const now = await withDb(async (q) => (await q(`select id, qr_token, pdf_ref, meta from certificates where enrolment_id = $1 and type = 'degree' and valid`, [orig.enrolment]))[0]);
  expect(now.id).not.toBe(orig.degree.id);
  expect(now.meta.replaces).toBe(orig.degree.id);
  const old = await withDb(async (q) => (await q(`select valid, replaced_by, revoked_reason from certificates where id = $1`, [orig.degree.id]))[0]);
  expect(old).toMatchObject({ valid: false, replaced_by: now.id });

  await page.goto(`/verify/${orig.degree.token}`);
  await expect(page.getByText("Certificate revoked")).toBeVisible();
  await expect(page.getByText(/corrected certificate has been issued/)).toBeVisible();
  await expect(page.getByText(orig.student)).toHaveCount(0); // no personal details for a revoked certificate
  // A reissued certificate is released only after a second person approves it (maker-checker).
  await page.goto(`/verify/${now.qr_token}`);
  await expect(page.getByText("Not yet issued")).toBeVisible();
  const sup = await page.context().browser()!.newPage();
  sup.on("dialog", (d) => d.accept());
  await login(sup, USERS.superadmin);
  await sup.goto("/admin/results/degrees?status=GRADUATED");
  await sup.getByRole("row").filter({ hasText: orig.student }).getByRole("button", { name: /Approve/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from certificates where id = $1`, [now.id]))[0].status), { timeout: 30_000 }).toBe("approved");
  await page.goto(`/verify/${now.qr_token}`);
  await expect(page.getByText("Valid certificate")).toBeVisible();
  await expect(page.getByText(orig.student).first()).toBeVisible();
});

test("a second valid certificate of the same kind is impossible (failure path)", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/results/degrees?status=GRADUATED");
  const row = page.getByRole("row").filter({ hasText: orig.student });
  await expect(row.getByRole("button", { name: /^Degree$/ })).toHaveCount(0);
  await expect(row.getByRole("button", { name: /^Provisional$/ })).toHaveCount(0);
  // Even a direct insert (e.g. a double-click race) is refused by the database.
  const err = await withDb((q) => q(`insert into certificates (enrolment_id, type, qr_token, valid) values ($1, 'provisional', md5(random()::text), true)`, [orig.enrolment]).then(() => "", (e: Error & { code?: string }) => e.code ?? e.message));
  expect(err).toBe("23505");
});

test("a revoked certificate verifies as revoked; an unknown token is simply not valid (failure path)", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/results/degrees?status=GRADUATED");
  const row = page.getByRole("row").filter({ hasText: orig.student });
  await row.getByTestId("cert-provisional").getByRole("button", { name: "Revoke" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Reason").fill("UFM");
  await dlg.getByRole("button", { name: "Revoke" }).click();
  // Too short: the form refuses before anything is sent, and the certificate stays valid.
  expect(await dlg.getByLabel("Reason").evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(false);
  expect((await withDb((q) => q(`select valid from certificates where id = $1`, [orig.provisional.id])))[0].valid).toBe(true);
  await dlg.getByLabel("Reason").fill("Malpractice finding UFM/2026/12");
  await dlg.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText(/provisional certificate revoked/)).toBeVisible();

  await page.goto(`/verify/${orig.provisional.token}`);
  await expect(page.getByText("Certificate revoked")).toBeVisible();
  await expect(page.getByText(orig.student)).toHaveCount(0);
  await page.goto("/verify/0000000000000000deadbeef00000000");
  await expect(page.getByText("Not a valid certificate")).toBeVisible();
});
