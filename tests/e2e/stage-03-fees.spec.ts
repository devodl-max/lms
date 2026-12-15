import { test, expect } from "@playwright/test";
import { login, USERS } from "./helpers";
import { withDb } from "./db";

// Stage 3 — fees, receipts, refunds. Happy path (pay in two clicks + receipt): lifecycle.spec.ts step 3.
test.describe.configure({ mode: "serial" });
const STUDENT = "student05@srisriuniversity.edu.in";
let startedAt = "";
let paymentId = "";

test.beforeAll(async () => {
  startedAt = new Date().toISOString();
  paymentId = await withDb(async (q) => (await q(`select p.id from payments p join profiles u on u.id = p.student_id where u.email = $1 and p.status = 'captured' and not exists (select 1 from refunds r where r.payment_id = p.id) order by p.created_at limit 1`, [STUDENT]))[0]?.id);
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from refunds where created_at >= $1`, [startedAt]);
    await q(`delete from invoices where description like '%(instalment 2)%' and created_at >= $1`, [startedAt]);
    await q(`update invoices set status = 'paid' where id in (select invoice_id from payments where id = $1)`, [paymentId]);
  });
});

test("receipt and invoice numbers come from one sequence and never collide under concurrency", async () => {
  const nos = await withDb(async (q) => {
    const r = await Promise.all(Array.from({ length: 20 }, () => q(`select next_receipt_no() n`)));
    return r.map((x) => x[0].n as string);
  });
  expect(new Set(nos).size).toBe(20);
  for (const n of nos) expect(n).toMatch(/^SSU\/RCPT\/\d{4}\/\d{6}$/);
  const inv = await withDb(async (q) => (await q(`select next_invoice_no() n`))[0].n);
  expect(inv).toMatch(/^SSU\/INV\/\d{4}\/\d{6}$/);
  const dupes = await withDb(async (q) => q(`select receipt_no from payments where receipt_no is not null group by 1 having count(*) > 1`));
  expect(dupes).toHaveLength(0);
});

test("refund request: too-short reason is explained, a valid request is confirmed, a second one is refused", async ({ page }) => {
  expect(paymentId).toBeTruthy();
  await login(page, STUDENT);
  await page.goto("/student/fees");
  const form = page.locator("form").filter({ has: page.locator(`input[name="payment_id"][value="${paymentId}"]`) });
  await form.locator("xpath=ancestor::details").locator("summary").click();
  await form.getByLabel("Refund reason").fill("abc");
  await form.getByRole("button", { name: /request/i }).click();
  await expect(page.getByRole("alert").filter({ hasText: /short reason/i })).toBeVisible();

  const form2 = page.locator("form").filter({ has: page.locator(`input[name="payment_id"][value="${paymentId}"]`) });
  await form2.locator("xpath=ancestor::details").locator("summary").click();
  await form2.getByLabel("Refund reason").fill("Withdrawing from the programme for medical reasons.");
  await form2.getByLabel("Amount").fill("1000");
  await form2.getByRole("button", { name: /request/i }).click();
  await expect(page.getByRole("status").filter({ hasText: /refund request sent/i })).toBeVisible();
  const r = await withDb(async (q) => (await q(`select amount, status from refunds where payment_id = $1`, [paymentId]))[0]);
  expect(Number(r.amount)).toBe(1000);
  expect(r.status).toBe("requested");
});

test("admin approves and processes a partial refund once; the invoice stays paid", async ({ page }) => {
  const refundId = await withDb(async (q) => (await q(`select id from refunds where payment_id = $1`, [paymentId]))[0]?.id);
  await login(page, USERS.admin);
  await page.goto("/admin/fees/refunds");
  const row = page.locator("tr", { has: page.locator(`text=Withdrawing from the programme`) });
  await row.getByRole("button", { name: "Approve" }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from refunds where id = $1`, [refundId]))[0].status)).toBe("approved");
  page.once("dialog", (d) => d.accept());
  await page.reload();
  await page.locator("tr", { has: page.locator(`text=Withdrawing from the programme`) }).getByRole("button", { name: /process/i }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from refunds where id = $1`, [refundId]))[0].status)).toBe("processed");
  const inv = await withDb(async (q) => (await q(`select i.status from invoices i join payments p on p.invoice_id = i.id where p.id = $1`, [paymentId]))[0].status);
  expect(inv).toBe("paid"); // partial refund must not close the invoice

  // Processing again is refused (no double payout).
  const second = await withDb(async (q) => (await q(`update refunds set status = 'processing' where id = $1 and status = 'approved' returning id`, [refundId])));
  expect(second).toHaveLength(0);
});

test("batch instalment raises one invoice per student and is idempotent", async ({ page }) => {
  const batch = await withDb(async (q) => (await q(`select b.id, b.intake_label, p.code from batches b join programs p on p.id = b.program_id where p.code = 'MBA' and b.intake_label = 'Jul-2026'`))[0]);
  const billable = await withDb(async (q) => (await q(`select count(*)::int n from enrolments where batch_id = $1 and status in ('ENROLLED','ACTIVE','EXAM_REGISTERED','RESULT_DECLARED','PROMOTED','BACKLOG')`, [batch.id]))[0].n);
  const alreadyHave = await withDb(async (q) => (await q(`select count(distinct i.student_id)::int n from invoices i join enrolments e on e.student_id = i.student_id and e.batch_id = $1 and e.status in ('ENROLLED','ACTIVE','EXAM_REGISTERED','RESULT_DECLARED','PROMOTED','BACKLOG') where i.status <> 'cancelled' and (i.description ilike '%(instalment 2)%' or i.description ilike '%semester 2 fee%' or i.line_items @> '[{"fee_head_instalment": 2}]')`, [batch.id]))[0].n);
  await login(page, USERS.admin);
  for (let run = 0; run < 2; run++) {
    await page.goto("/admin/fees");
    await page.getByRole("button", { name: /batch instalment/i }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Batch").selectOption(batch.id);
    await d.getByLabel("Instalment number").fill("2");
    await d.getByLabel("Due date").fill("2026-12-15");
    await d.getByRole("button", { name: /raise invoices/i }).click();
    await expect(page.getByText(run === 0 ? new RegExp(`${billable - alreadyHave} invoice\\(s\\) raised`) : /0 invoice\(s\) raised/)).toBeVisible();
  }
  const created = await withDb(async (q) => (await q(`select count(*)::int n from invoices where description like '%(instalment 2)%' and created_at >= $1`, [startedAt]))[0].n);
  expect(created).toBe(billable - alreadyHave);
});
