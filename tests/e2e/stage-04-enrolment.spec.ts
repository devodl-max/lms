import { test, expect } from "@playwright/test";
import { login, USERS } from "./helpers";
import { withDb } from "./db";

// Stage 4 — enrolment, credentials, bulk import. Online-payment enrolment: lifecycle.spec.ts step 3.
test.describe.configure({ mode: "serial" });

const s = Date.now().toString().slice(-6);
const good = [
  { name: `Import One ${s}`, email: `imp1.${s}@example.com`, mobile: `93${s}01`.slice(0, 10) },
  { name: `Import Two ${s}`, email: `imp2.${s}@example.com`, mobile: `93${s}02`.slice(0, 10) },
];
const csv = [
  "name,email,mobile,program_code,batch_label,dob,gender,category,fee_paid,address",
  `${good[0].name},${good[0].email},${good[0].mobile},MBA,Jul-2026,1995-03-03,female,GEN,yes,Cuttack`,
  `${good[1].name},${good[1].email},${good[1].mobile},MBA,Jul-2026,1994-04-04,male,OBC,yes,Bhubaneswar`,
  `Bad Email ${s},not-an-email,9312345670,MBA,Jul-2026,1995-01-01,male,GEN,yes,Puri`,
  `Bad Program ${s},badprog.${s}@example.com,9312345671,XYZ,Jul-2026,1995-01-01,male,GEN,yes,Puri`,
  `Duplicate ${s},${good[0].email},9312345672,MBA,Jul-2026,1995-01-01,male,GEN,yes,Puri`,
].join("\n");

test.afterAll(async () => {
  await withDb(async (q) => {
    const users = await q(`select id from profiles where email = any($1)`, [good.map((g) => g.email)]);
    const ids = users.map((u) => u.id);
    if (!ids.length) return;
    await q(`delete from status_transitions where entity_id in (select id from enrolments where student_id = any($1)) or entity_id in (select id from applications where user_id = any($1))`, [ids]);
    await q(`delete from payments where student_id = any($1)`, [ids]);
    await q(`delete from invoices where student_id = any($1)`, [ids]);
    await q(`delete from enrolments where student_id = any($1)`, [ids]);
    await q(`delete from applications where user_id = any($1)`, [ids]);
    await q(`delete from auth.users where id = any($1)`, [ids]);
  });
});

test("bulk import validates rows, offers an error file, and enrols valid students end to end", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, USERS.admin);
  await page.goto("/admin/students/import");
  await page.getByLabel("Upload student file").setInputFiles({ name: "batch.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Valid", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /import 2 valid rows/i })).toBeEnabled();

  // Error report for the three bad rows (failure path) is downloadable with reasons.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /error/i }).first().click()]);
  const text = await (await dl.createReadStream())!.toArray().then((c) => Buffer.concat(c).toString());
  expect(text).toMatch(/invalid email/);
  expect(text).toMatch(/unknown program XYZ/);
  expect(text).toMatch(/duplicate email of row 1/);

  await page.getByRole("button", { name: /import 2 valid rows/i }).click();
  await expect(page.getByText(/2\/2 students imported/)).toBeVisible({ timeout: 180_000 });

  for (const g of good) {
    const e = await withDb(async (q) => (await q(`select e.id, e.enrolment_id, e.workspace_email, (select count(*)::int from mentor_assignments m where m.student_id = e.student_id and m.active) mentors
      from enrolments e join profiles p on p.id = e.student_id where p.email = $1`, [g.email]))[0]);
    expect(e?.enrolment_id).toMatch(/^SSU\/OL\/MBA\/\d{4}\/\d{4}$/);
    expect(e?.workspace_email).toMatch(/@srisriuniversity\.edu\.in$/); // workspace account provisioned automatically
    expect(e?.mentors).toBe(1);
    const welcome = await withDb(async (q) => (await q(`select n.body from notifications n join profiles p on p.id = n.user_id where p.email = $1 and n.type = 'welcome' order by n.created_at desc limit 1`, [g.email]))[0]);
    expect(welcome?.body ?? "").toContain(e.enrolment_id);
    expect(welcome?.body ?? "").toMatch(/\/login/);
    const idcard = await page.request.get(`/api/idcard/${e.id}`);
    expect(idcard.ok()).toBeTruthy();
    expect((await idcard.body()).subarray(0, 4).toString()).toBe("%PDF");
  }
  const intro = await withDb(async (q) => (await q(`select count(*)::int n from notifications where type = 'mentor_new_learner' and body like $1`, [`%Import One ${s}%`]))[0].n);
  expect(intro).toBe(1);
});

test("re-importing the same students is reported per row, not as a crash (failure path)", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, USERS.admin);
  await page.goto("/admin/students/import");
  const again = [csv.split("\n")[0], csv.split("\n")[1]].join("\n");
  await page.getByLabel("Upload student file").setInputFiles({ name: "again.csv", mimeType: "text/csv", buffer: Buffer.from(again) });
  await page.getByRole("button", { name: /import 1 valid row/i }).click();
  await expect(page.getByText(/0\/1 students imported/)).toBeVisible({ timeout: 120_000 });
  const n = await withDb(async (q) => (await q(`select count(*)::int n from enrolments e join profiles p on p.id = e.student_id where p.email = $1`, [good[0].email]))[0].n);
  expect(n).toBe(1);
});
