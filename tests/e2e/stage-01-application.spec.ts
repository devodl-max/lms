import { test, expect, type Page } from "@playwright/test";
import { withDb, latestOtp } from "./db";
import { continueStep, fillAcademics, saveAbc, savePersonal, startWithKyc, verifyContacts } from "./apply-flow";

// The admission module is archived (admissions run on the separate SSU admissions portal; see lib/features.ts).
test.skip(process.env.NEXT_PUBLIC_ADMISSIONS_ENABLED !== "true", "Admission module archived");


// Stage 1 — public application & applicant status. Happy path: lifecycle.spec.ts step 1.
// These cover the most likely failure paths a real applicant hits.

async function startAndSavePersonal(page: Page, email: string, mobile: string, program = "MBA") {
  await page.setViewportSize({ width: 360, height: 780 });
  await startWithKyc(page, { program, name: "Stage One Tester", dob: "1994-01-01", mobile });
  await savePersonal(page, { email, mobile });
}

const cleanup = (email: string) => withDb(async (q) => {
  await q(`delete from application_documents where application_id in (select id from applications where email = $1)`, [email]);
  await q(`delete from applications where email = $1 or applicant->>'full_name' = 'Stage One Tester' and status = 'DRAFT' and created_at > now() - interval '1 hour' and email is null`, [email]);
  await q(`delete from otp_codes where target = $1`, [email]);
});

test("wrong OTP shows an inline error with attempts left, then locks after 5 tries", async ({ page }) => {
  const s = Date.now().toString().slice(-7);
  const email = `s1.otp.${s}@example.com`;
  try {
    await startAndSavePersonal(page, email, `96${s.padStart(8, "0").slice(-8)}`);
    await page.getByRole("button", { name: "Send code" }).first().click();
    const box = page.getByLabel("Email verification code");
    await expect(box).toBeVisible();
    await expect.poll(() => latestOtp(email)).toBeTruthy();
    const real = (await latestOtp(email))!;
    const wrong = real === "000000" ? "111111" : "000000";
    for (let i = 1; i <= 4; i++) {
      await box.fill(wrong);
      await page.getByRole("button", { name: "Verify", exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: `${5 - i} attempt` })).toBeVisible();
    }
    await box.fill(wrong);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /too many wrong attempts/i })).toBeVisible();
    // The real code no longer works once locked.
    await box.fill(real);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /expired|request a new code/i })).toBeVisible();
  } finally {
    await cleanup(email);
  }
});

test("resending a code immediately is throttled", async ({ page }) => {
  const s = Date.now().toString().slice(-7);
  const email = `s1.resend.${s}@example.com`;
  try {
    await startAndSavePersonal(page, email, `95${s.padStart(8, "0").slice(-8)}`);
    await page.getByRole("button", { name: "Send code" }).first().click();
    await expect(page.getByLabel("Email verification code")).toBeVisible();
    await page.getByRole("button", { name: /resend code/i }).first().click();
    await expect(page.getByRole("alert").filter({ hasText: /please wait \d+ seconds/i })).toBeVisible();
    expect(await withDb(async (q) => (await q(`select count(*)::int n from otp_codes where target = $1`, [email]))[0].n)).toBe(1);
  } finally {
    await cleanup(email);
  }
});

test("eligibility warns when graduation marks are below the programme minimum", async ({ page }) => {
  const s = Date.now().toString().slice(-7);
  const email = `s1.elig.${s}@example.com`;
  const mobile = `94${s.padStart(8, "0").slice(-8)}`;
  try {
    await startAndSavePersonal(page, email, mobile);
    await verifyContacts(page, email, mobile);
    await continueStep(page);
    await fillAcademics(page, [
      { level: "10th", board: "CBSE", year: "2010", pct: "70" },
      { level: "12th", board: "CBSE", year: "2012", pct: "65" },
      { level: "graduation", board: "Utkal", year: "2016", pct: "42" },
    ]);
    await expect(page.getByText(/Graduation marks 42% are below the minimum 50%/)).toBeVisible();
    await expect(page.getByText(/you meet the eligibility criteria/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^continue/i })).toBeEnabled(); // soft warning, not a block
  } finally {
    await cleanup(email);
  }
});

test("status lookup with the wrong contact does not reveal the application", async ({ page }) => {
  const tid = await withDb(async (q) => (await q(`select tracking_id from applications order by created_at desc limit 1`))[0]?.tracking_id);
  await page.goto("/apply/status");
  await page.getByLabel("Tracking ID").fill(tid);
  await page.getByLabel("Registered email or mobile").fill("someone.else@example.com");
  await page.getByRole("button", { name: /show status/i }).click();
  await expect(page).toHaveURL(/error=nomatch/);
  await expect(page.getByText(/no application matches/i)).toBeVisible();
  const direct = await page.goto(`/apply/status/${tid}`);
  expect(direct?.url()).toMatch(/error=verify/);
});

test("the draft cookie works over plain http and the tracker never loops a draft owner to Resume (regression)", async ({ page, context }) => {
  const s = Date.now().toString().slice(-7);
  const email = `s1.loop.${s}@example.com`;
  try {
    await startAndSavePersonal(page, email, `93${s.padStart(8, "0").slice(-8)}`);
    const cookie = (await context.cookies()).find((c) => c.name === "ssu_apply_tid");
    expect(cookie?.secure, "Secure cookies are dropped on http:// by Safari/Firefox").toBe(false);
    await page.goto(`/apply/status/${cookie!.value}`);
    await expect(page.getByRole("link", { name: "Continue application" })).toBeVisible();
    await page.getByRole("link", { name: "Continue application" }).click();
    await expect(page).toHaveURL(/\/apply\/MBA/);
    await expect(page.getByRole("heading", { name: "Personal details" })).toBeVisible(); // lands on the next open step
    await page.goto("/apply/resume");
    await expect(page.getByText("Draft found in this browser")).toBeVisible();
  } finally {
    await cleanup(email);
  }
});

test("Aadhaar via DigiLocker is mandatory, ABC ID is validated, and tests follow the programme", async ({ page }) => {
  const s = Date.now().toString().slice(-7);
  const email = `s1.abc.${s}@example.com`;
  const mobile = `92${s.padStart(8, "0").slice(-8)}`;
  try {
    await page.goto("/apply/MBA");
    await page.getByRole("button", { name: /start application|continue/i }).click();
    // No way past the DigiLocker step without verifying.
    await expect(page.getByText("Aadhaar verification is required to continue.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^continue/i })).toHaveCount(0);
    await page.getByLabel("Aadhaar-linked mobile number").fill(mobile);
    await page.getByRole("button", { name: /verify with digilocker/i }).click();
    await page.getByLabel("DigiLocker OTP").fill("000000");
    await page.getByRole("button", { name: /verify & fetch details/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /aadhaar verification failed/i })).toBeVisible();
    await page.getByLabel("DigiLocker OTP").fill("123456");
    await page.getByRole("button", { name: /verify & fetch details/i }).click();
    await expect(page.getByText("Aadhaar verified through DigiLocker")).toBeVisible();
    await continueStep(page);
    // Identity is locked to Aadhaar; the permanent address arrives pre-filled.
    await expect(page.getByText("from Aadhaar").first()).toBeVisible();
    await expect(page.getByLabel("Permanent — PIN code")).toHaveValue("753014");
    await savePersonal(page, { email, mobile });
    await verifyContacts(page, email, mobile);
    await continueStep(page);
    // MBA offers management tests (CAT, XAT, MAT, CMAT, GMAT…).
    await page.getByRole("button", { name: /add a test/i }).click();
    const opts = await page.getByLabel("Entrance test 1").locator("option").allTextContents();
    expect(opts.join("|")).toMatch(/CAT .*XAT .*MAT .*CMAT .*GMAT/s);
    expect(opts.join("|")).not.toMatch(/NIMCET/);
    await page.getByRole("button", { name: /remove test 1/i }).click();
    await fillAcademics(page, [
      { level: "10th", board: "BSE Odisha", year: "2010", pct: "70" },
      { level: "12th", board: "CHSE Odisha", year: "2012", pct: "65" },
      { level: "graduation", board: "Utkal University", year: "2016", pct: "61" },
    ]);
    await expect(page.getByText(/you meet the eligibility criteria/i)).toBeVisible();
    await continueStep(page);
    // The ABC ID found in DigiLocker during eKYC is pre-filled.
    await expect(page.getByText("Fetched from your DigiLocker")).toBeVisible();
    // ABC / APAAR: explanation + steps are shown; a fake number is refused.
    await expect(page.getByText(/Academic Bank of Credits/).first()).toBeVisible();
    await expect(page.getByText(/Find "ABC ID" \/ "APAAR ID"/)).toBeVisible();
    await page.getByLabel(/ABC \/ APAAR ID \(12 digits\)/).fill("111111111111");
    await page.getByRole("checkbox", { name: /is my own/i }).check();
    await page.getByRole("button", { name: /save abc \/ apaar id/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /does not look like a real/i })).toBeVisible();
    await saveAbc(page, `72${s.padStart(10, "0").slice(-10)}`);
    await continueStep(page);
    // Documents follow the programme: graduation marksheet + degree certificate are required for PG.
    await expect(page.getByText("Graduation marksheets (all semesters / consolidated)")).toBeVisible();
    await expect(page.getByRole("button", { name: /^continue/i })).toBeDisabled();
  } finally {
    await cleanup(email);
  }
});

test("an ABC ID created after eKYC can be fetched from DigiLocker; sessions are kept server-side and used once", async ({ page }) => {
  const s = Date.now().toString().slice(-7);
  const email = `s1.fetch.${s}@example.com`;
  const mobile = `91${s.padStart(8, "0").slice(-8)}`;
  const abc = `83${s.padStart(10, "0").slice(-10)}`;
  try {
    await startWithKyc(page, { name: "Stage One Tester", dob: "1994-01-01", mobile, abcInDigiLocker: "" });
    await savePersonal(page, { email, mobile });
    await verifyContacts(page, email, mobile);
    await continueStep(page);
    await fillAcademics(page, [
      { level: "10th", board: "CBSE", year: "2010", pct: "70" },
      { level: "12th", board: "CBSE", year: "2012", pct: "65" },
      { level: "graduation", board: "Utkal", year: "2016", pct: "60" },
    ]);
    await continueStep(page);
    await expect(page.getByLabel(/ABC \/ APAAR ID \(12 digits\)/)).toHaveValue("");
    await page.getByLabel("Test mode — ABC ID now in DigiLocker").fill(abc);
    await page.getByRole("button", { name: "Fetch from DigiLocker" }).click();
    await page.getByLabel("DigiLocker OTP").fill("123456");
    await page.getByRole("button", { name: "Fetch", exact: true }).click();
    await expect(page.getByLabel(/ABC \/ APAAR ID \(12 digits\)/)).toHaveValue(abc.replace(/(\d{4})(?=\d)/g, "$1 "));
    await expect(page.getByText("Fetched from your DigiLocker")).toBeVisible();
    // Identity was not changed by the re-run, and no DigiLocker session is left behind.
    const row = await withDb(async (q) => (await q(`select a.applicant->>'full_name' n, a.kyc->>'abc_id' abc, (select count(*)::int from identity_sessions i where i.application_id = a.id) open from applications a where a.email = $1`, [email]))[0]);
    expect(row).toMatchObject({ n: "Stage One Tester", abc, open: 0 });
    await saveAbc(page, abc);
  } finally {
    await cleanup(email);
  }
});
