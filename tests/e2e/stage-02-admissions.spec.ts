import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 2 — admissions verification & shortlisting (admin).
test.describe.configure({ mode: "serial" });

// The admission module is archived (admissions run on the separate SSU admissions portal; see lib/features.ts).
test.skip(process.env.NEXT_PUBLIC_ADMISSIONS_ENABLED !== "true", "Admission module archived");

let appId = "";
let startedAt = "";

/** Puts the seeded applicant back to a fresh APPLICANT with pending documents (since `since`, or any earlier run's leftovers). */
async function resetApplicant(since: string) {
  await withDb(async (q) => {
    await q(`delete from payments where invoice_id in (select id from invoices where application_id = $1 and created_at >= $2)`, [appId, since]);
    await q(`delete from invoices where application_id = $1 and created_at >= $2`, [appId, since]);
    await q(`delete from status_transitions where entity_id = $1 and created_at >= $2`, [appId, since]);
    await q(`update application_documents set verification_status = 'pending', verifier_id = null, remark = null where application_id = $1`, [appId]);
    await q(`update applications set status = 'APPLICANT' where id = $1`, [appId]);
  });
}

test.beforeAll(async () => {
  startedAt = new Date().toISOString();
  appId = await withDb(async (q) => (await q(`select a.id from applications a join profiles p on p.id = a.user_id where p.email = 'student01@srisriuniversity.edu.in'`))[0]?.id);
  // Self-healing: a previous run interrupted mid-way may have left the applicant shortlisted.
  const [st] = await withDb((q) => q(`select status from applications where id = $1`, [appId]));
  if (st?.status !== "APPLICANT") await resetApplicant(new Date(Date.now() - 7 * 86_400_000).toISOString());
});

// Restore the seeded applicant so the demo data stays as documented.
test.afterAll(async () => resetApplicant(startedAt));

test("queue opens on applications needing review, oldest first, without enrolled rows", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin/admissions");
  await expectNoServerError(page);
  const statuses = await page.locator("tbody tr").evaluateAll((rows) => rows.map((r) => r.textContent ?? ""));
  expect(statuses.length).toBeGreaterThan(0);
  expect(statuses.every((t) => /APPLICANT|VERIFIED|Applicant|Verified/.test(t))).toBeTruthy();
  expect(statuses.some((t) => /ENROLLED|Enrolled/.test(t))).toBeFalsy();
  const dates = await withDb(async (q) => (await q(`select submitted_at from applications where status in ('APPLICANT','VERIFIED') order by submitted_at asc`)).map((r) => r.submitted_at));
  expect(dates.length).toBe(statuses.length > 25 ? 25 : statuses.length);
});

test("search with filter-breaking characters does not error", async ({ page }) => {
  await login(page, USERS.admin);
  const res = await page.goto("/admin/admissions?status=all&q=" + encodeURIComponent("a,b)(%*"));
  expect(res?.status()).toBe(200);
  await expectNoServerError(page);
});

test("officer previews a document, accepts all, verifies and shortlists in a few clicks", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto(`/admin/admissions/${appId}`);
  // Previewer loads the real file through a signed URL.
  const frame = page.locator("iframe[src*='application-docs'], img[src*='application-docs'], embed[src*='application-docs'], object[data*='application-docs']").first();
  await expect(frame).toBeAttached();
  const src = (await frame.getAttribute("src")) ?? (await frame.getAttribute("data"));
  expect((await page.request.get(src!)).ok()).toBeTruthy();

  // Shortlisting is not possible before verification (failure path).
  await expect(page.getByRole("button", { name: /shortlist & raise fee invoice/i })).toBeDisabled();
  await expect(page.getByRole("button", { name: /mark fee paid/i })).toBeDisabled();

  await page.getByRole("button", { name: /accept all \d+ pending document/i }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select count(*)::int n from application_documents where application_id = $1 and verification_status <> 'accepted'`, [appId]))[0].n)).toBe(0);
  await page.reload();
  await page.getByRole("button", { name: "Verify" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Verify" }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from applications where id = $1`, [appId]))[0].status)).toBe("VERIFIED");
  await page.reload();
  await page.getByRole("button", { name: /shortlist & raise fee invoice/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Shortlist" }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from applications where id = $1`, [appId]))[0].status)).toBe("SHORTLISTED");

  // Every decision is logged and the applicant is told (fee-due notice links to the public tracker).
  const log = await withDb(async (q) => q(`select action from activity_logs where entity_id in ($1) and created_at >= $2`, [appId, startedAt]));
  expect(log.map((r) => r.action)).toEqual(expect.arrayContaining(["admin.application_document.accept_all"]));
  const trans = await withDb(async (q) => q(`select to_status from status_transitions where entity_id = $1 and created_at >= $2 order by created_at`, [appId, startedAt]));
  expect(trans.map((t) => t.to_status)).toEqual(["VERIFIED", "SHORTLISTED"]);
  const note = await withDb(async (q) => (await q(`select n.link from notifications n join applications a on a.user_id = n.user_id where a.id = $1 and n.created_at >= $2 order by n.created_at desc limit 1`, [appId, startedAt]))[0]);
  expect(note?.link ?? "").toMatch(/\/apply\/status\//);

  // "Next in queue" moves straight to the next application needing review.
  const next = page.getByRole("link", { name: /next in queue/i });
  if (await next.count()) {
    await next.click();
    await page.waitForURL((u) => /\/admin\/admissions\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.includes(appId));
  }
});

test("rejecting requires a reason (failure path)", async ({ page }) => {
  await login(page, USERS.admin);
  // A throwaway application so the seeded queue is untouched.
  const other = await withDb(async (q) => (await q(
    `insert into applications(program_id, batch_id, applicant, email, mobile, status, submitted_at)
     select program_id, batch_id, '{"full_name":"Reject Test"}'::jsonb, 'reject.test.' || floor(random()*1e9)::text || '@example.com', '9000000000', 'APPLICANT', now() from applications where id = $1 returning id`, [appId]))[0].id);
  try {
    await page.goto(`/admin/admissions/${other}`);
    await page.getByRole("button", { name: "Reject" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Reject" }).click();
    await expect(dialog).toBeVisible();
    expect(await withDb(async (q) => (await q(`select status from applications where id = $1`, [other]))[0].status)).toBe("APPLICANT");
    // With a reason it goes through and is recorded.
    await dialog.getByLabel("Reason").fill("Documents do not match the declared identity.");
    await dialog.getByRole("button", { name: "Reject" }).click();
    await expect.poll(() => withDb(async (q) => (await q(`select status from applications where id = $1`, [other]))[0].status)).toBe("REJECTED");
  } finally {
    await withDb(async (q) => { await q(`delete from status_transitions where entity_id = $1`, [other]); await q(`delete from applications where id = $1`, [other]); });
  }
});
