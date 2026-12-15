import { expect, type Page } from "@playwright/test";
import { latestOtp } from "./db";

/** Shared drivers for the 8-step application wizard (Program → DigiLocker → Personal → Academics → ABC → Documents → Consent → Review). */

export const continueStep = (page: Page) => page.getByRole("button", { name: /^continue/i }).click();

/** Step 1 + 2: start an application and pass the (mock) DigiLocker eKYC with the given Aadhaar name / DOB. */
export async function startWithKyc(page: Page, opts: { program?: string; name: string; dob: string; mobile: string; abcInDigiLocker?: string }) {
  await page.goto(`/apply/${opts.program ?? "MBA"}`);
  await page.getByRole("button", { name: /start application|continue/i }).click();
  await expect(page.getByRole("heading", { name: /aadhaar verification through digilocker/i })).toBeVisible();
  await page.getByLabel("Aadhaar-linked mobile number").fill(opts.mobile);
  await page.getByText(/test mode — simulated eaadhaar data/i).click();
  await page.getByLabel("Name on Aadhaar").fill(opts.name);
  await page.getByLabel("Date of birth on Aadhaar").fill(opts.dob);
  if (opts.abcInDigiLocker !== undefined) await page.getByLabel("ABC / APAAR ID in DigiLocker").fill(opts.abcInDigiLocker);
  await page.getByRole("button", { name: /verify with digilocker/i }).click();
  await page.getByLabel("DigiLocker OTP").fill("123456");
  await page.getByRole("button", { name: /verify & fetch details/i }).click();
  await expect(page.getByText("Aadhaar verified through DigiLocker")).toBeVisible();
  await expect(page.getByTestId("kyc-name")).toHaveText(opts.name);
  await continueStep(page);
}

/** Step 3: family + contact details (identity and permanent address are pre-filled from DigiLocker). */
export async function savePersonal(page: Page, opts: { email: string; mobile: string }) {
  await page.getByLabel("Father's name").fill("Ramesh Kumar");
  await page.getByLabel("Mother's name").fill("Sunita Devi");
  await page.getByLabel("Email").first().fill(opts.email);
  await page.getByLabel("Mobile (10 digits)").fill(opts.mobile);
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("button", { name: /saved/i })).toBeVisible();
}

export async function verifyContacts(page: Page, email: string, mobile: string) {
  for (const [label, target] of [["Email", email], ["Mobile", mobile]] as const) {
    await page.getByRole("button", { name: "Send code" }).first().click();
    await expect(page.getByLabel(`${label} verification code`)).toBeVisible();
    let code: string | undefined;
    await expect.poll(async () => (code = await latestOtp(target)), { timeout: 15_000 }).toBeTruthy();
    await page.getByLabel(`${label} verification code`).fill(code!);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByLabel(`${label} verification code`)).toHaveCount(0);
  }
}

const GROUP: Record<string, RegExp> = { "10th": /^Class 10/, "12th": /^Class 12/, graduation: /^Graduation/ };

/** Step 4: fill Class 10 / 12 / graduation rows ([board, year, percentage]) and declare no entrance test (or one). */
export async function fillAcademics(page: Page, rows: { level: "10th" | "12th" | "graduation"; board: string; year: string; pct: string; degree?: string }[], test?: { code: string; percentile: string }) {
  for (const r of rows) {
    const g = page.getByRole("group", { name: GROUP[r.level] });
    await g.getByLabel(r.level === "graduation" ? "University" : "Board", { exact: true }).fill(r.board);
    if (r.level === "graduation") await g.getByLabel("Degree", { exact: true }).fill(r.degree ?? "B.Com.");
    await g.getByLabel("Year of passing").fill(r.year);
    await g.getByLabel("Percentage", { exact: true }).fill(r.pct);
  }
  if (test) {
    await page.getByRole("button", { name: /add a test/i }).click();
    await page.getByLabel("Entrance test 1").selectOption(test.code);
    await page.getByLabel("Percentile").fill(test.percentile);
  } else {
    await page.getByRole("checkbox", { name: /not taken any national/i }).click();
  }
  await page.getByRole("button", { name: /save & check eligibility/i }).click();
}

/** Step 5: ABC / APAAR ID. */
export async function saveAbc(page: Page, abcId: string) {
  await page.getByLabel(/ABC \/ APAAR ID \(12 digits\)/).fill(abcId);
  await page.getByRole("checkbox", { name: /is my own/i }).check();
  await page.getByRole("button", { name: /save abc \/ apaar id/i }).click();
  await expect(page.getByRole("button", { name: /^saved/i })).toBeVisible();
}
