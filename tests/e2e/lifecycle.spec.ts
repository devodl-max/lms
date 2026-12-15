import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb, fastForwardToDegree } from "./db";
import { continueStep, fillAcademics, saveAbc, savePersonal, startWithKyc, verifyContacts } from "./apply-flow";

// The admission module is archived (admissions run on the separate SSU admissions portal; see lib/features.ts).
test.skip(process.env.NEXT_PUBLIC_ADMISSIONS_ENABLED !== "true", "Admission module archived");


/**
 * THE end-to-end student journey, application → verifiable degree certificate, driven through the UI.
 * Run after every review stage. Only the multi-year academic calendar is compressed (see fastForwardToDegree).
 */
test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString().slice(-7);
const applicant = {
  name: `Asha E2E ${stamp}`,
  email: `asha.e2e.${stamp}@example.com`,
  mobile: `98${stamp.padStart(8, "0").slice(-8)}`,
  abc: `71${stamp.padStart(10, "0").slice(-10)}`,
};
let trackingId = "";
let applicationId = "";
let enrolmentId = "";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("1. applicant completes the online application on a phone-sized screen", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/apply/MBA");
  await expect(page.getByTestId("brand-tagline").first()).toBeVisible();
  // Aadhaar eKYC through (mock) DigiLocker — name / DOB / address are fetched from it and locked.
  await startWithKyc(page, { name: applicant.name, dob: "1996-05-14", mobile: applicant.mobile });

  // Personal details + contact verification (OTPs are read from the mock adapters' otp_codes rows).
  await savePersonal(page, { email: applicant.email, mobile: applicant.mobile });
  await verifyContacts(page, applicant.email, applicant.mobile);
  await continueStep(page);

  // Academic background + a national entrance test (CAT)
  await fillAcademics(page, [
    { level: "10th", board: "CBSE", year: "2012", pct: "78" },
    { level: "12th", board: "CBSE", year: "2014", pct: "74" },
    { level: "graduation", board: "Utkal University", year: "2017", pct: "68", degree: "B.Com." },
  ], { code: "CAT", percentile: "82.5" });
  await expect(page.getByRole("button", { name: /^continue/i })).toBeEnabled();
  await continueStep(page);

  // ABC / APAAR ID
  await saveAbc(page, applicant.abc);
  await continueStep(page);

  // Documents: upload a file for every slot (including the CAT scorecard).
  await expect(page.getByText("CAT scorecard")).toBeVisible();
  const inputs = page.locator('input[type="file"]');
  const n = await inputs.count();
  for (let i = 0; i < n; i++) {
    await inputs.nth(i).setInputFiles({ name: `doc-${i}.png`, mimeType: "image/png", buffer: PNG });
    await expect(page.getByText("Replace")).toHaveCount(i + 1, { timeout: 30_000 });
  }
  await continueStep(page);

  // Consent
  await page.getByRole("checkbox", { name: /accept declaration/i }).click();
  await continueStep(page);

  // Review + CAPTCHA + submit
  await page.getByRole("checkbox", { name: /not a robot/i }).check();
  await page.getByRole("button", { name: /submit application/i }).click();
  await expect(page.getByText(/submitted/i).first()).toBeVisible({ timeout: 30_000 });

  const row = await withDb(async (q) => (await q(`select id, tracking_id, status, abc_id, aadhaar_verified, kyc->>'name' kyc_name, entrance_tests from applications where email = $1`, [applicant.email]))[0]);
  expect(row?.status).toBe("APPLICANT");
  expect(row).toMatchObject({ abc_id: applicant.abc, aadhaar_verified: true, kyc_name: applicant.name });
  expect(row.entrance_tests[0]).toMatchObject({ test: "CAT", percentile: "82.5" });
  trackingId = row.tracking_id;
  applicationId = row.id;
});

test("2. admissions officer verifies documents and shortlists", async ({ page }) => {
  test.setTimeout(180_000);
  expect(applicationId).toBeTruthy();
  await login(page, USERS.admin);
  await page.goto(`/admin/admissions/${applicationId}`);
  await expectNoServerError(page);
  const accept = page.getByRole("button", { name: "Accept", exact: true });
  const count = await accept.count();
  for (let i = 0; i < count; i++) {
    await page.getByRole("button", { name: "Accept", exact: true }).and(page.locator(":not([disabled])")).first().click();
    await expect(page.getByRole("button", { name: "Accept", exact: true }).and(page.locator("[disabled]"))).toHaveCount(i + 1, { timeout: 45_000 });
  }
  await page.getByRole("button", { name: "Verify" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Verify" }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from applications where id = $1`, [applicationId]))[0].status), { timeout: 20_000 }).toBe("VERIFIED");
  await page.getByRole("button", { name: /shortlist & raise fee invoice/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Shortlist" }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select status from applications where id = $1`, [applicationId]))[0].status), { timeout: 20_000 }).toBe("SHORTLISTED");
});

test("3. applicant pays the fee from the public tracker and is enrolled automatically", async ({ page }) => {
  test.setTimeout(180_000);
  expect(trackingId).toBeTruthy();
  await page.goto("/apply/status");
  await page.getByLabel("Tracking ID").fill(trackingId);
  await page.getByLabel("Registered email or mobile").fill(applicant.email);
  await page.getByRole("button", { name: /show status/i }).click();
  await expect(page).toHaveURL(new RegExp(`/apply/status/${trackingId}`));
  await page.getByRole("button", { name: /pay now/i }).click();
  await expect(page).toHaveURL(/\/pay\//);
  await page.getByRole("button", { name: /^pay /i }).click();
  await expect(page.getByText(/payment successful/i)).toBeVisible({ timeout: 30_000 });

  const e = await withDb(async (q) => (await q(`select e.id, e.enrolment_id, a.status from enrolments e join applications a on a.id = e.application_id where a.id = $1`, [applicationId]))[0]);
  expect(e?.status).toBe("ENROLLED");
  expect(e?.enrolment_id).toMatch(/^SSU\/OL\/MBA\/\d{4}\/\d{4}$/);
  enrolmentId = e.id;
  // Enrolment carries the ABC / APAAR ID and the Aadhaar flag onto the student profile.
  const prof = await withDb(async (q) => (await q(`select p.abc_id, p.aadhaar_verified from profiles p join applications a on a.user_id = p.id where a.id = $1`, [applicationId]))[0]);
  expect(prof).toMatchObject({ abc_id: applicant.abc, aadhaar_verified: true });
});

test("4. after the academic years, admin issues the degree and it verifies publicly", async ({ page }) => {
  test.setTimeout(180_000);
  expect(enrolmentId).toBeTruthy();
  await fastForwardToDegree(enrolmentId);
  await login(page, USERS.admin);
  await page.goto("/admin/results/degrees");
  const row = page.locator("tr", { hasText: applicant.name });
  await expect(row).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: /degree/i }).click();
  let token: string | undefined;
  await expect.poll(async () => (token = await withDb(async (q) => (await q(`select qr_token from certificates where enrolment_id = $1 and type = 'degree'`, [enrolmentId]))[0]?.qr_token)), { timeout: 60_000 }).toBeTruthy();

  await page.context().clearCookies();
  await page.goto(`/verify/${token}`);
  await expect(page.getByText(applicant.name)).toBeVisible();
  await expect(page.getByText(/valid/i).first()).toBeVisible();
  await expect(page.getByText(/not a valid/i)).toHaveCount(0);
});

test.afterAll(async () => {
  // Leave the demo data clean: remove this run's applicant (enrolment, application, auth user cascade through profiles).
  await withDb(async (q) => {
    const [a] = await q(`select user_id from applications where email = $1`, [applicant.email]);
    await q(`delete from status_transitions where entity_id in (select id from applications where email = $1) or entity_id in (select id from enrolments where application_id in (select id from applications where email = $1))`, [applicant.email]);
    await q(`delete from certificates where enrolment_id in (select id from enrolments where application_id in (select id from applications where email = $1))`, [applicant.email]);
    await q(`delete from enrolments where application_id in (select id from applications where email = $1)`, [applicant.email]);
    await q(`delete from payments where invoice_id in (select id from invoices where application_id in (select id from applications where email = $1))`, [applicant.email]);
    await q(`delete from invoices where application_id in (select id from applications where email = $1)`, [applicant.email]);
    await q(`delete from applications where email = $1`, [applicant.email]);
    if (a?.user_id) await q(`delete from auth.users where id = $1`, [a.user_id]);
  });
});
