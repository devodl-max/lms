"use server";
import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { logActivity, verifyCaptcha } from "@/lib/auth";
import { issueOtp, checkOtpCode, otpMessage } from "@/lib/otp";
import { getAdapters } from "@/lib/adapters-safe";
import { TRACKING_COOKIE, STATUS_COOKIE_PREFIX, applyCookieOpts, checkEligibility, ensureApplicantUser, notify, type AcademicRow, type Eligibility } from "@/lib/apply";
import { ABC_ID_RE, INDIAN_STATES, cgpaToPercent, docTypesFor, testsFor } from "@/lib/apply-catalog";
import type { Json, TablesUpdate } from "@/lib/db/types";
import { applyKyc, draftFromRow, loadIdentitySession, saveIdentitySession, dropIdentitySession } from "./draft";
import type { ActionResult, DraftState } from "./types";

/* ------------------------------------------------------------------ helpers */
async function loadDraft(trackingId: string, allowSubmitted = false): Promise<DraftState | null> {
  const jar = await cookies();
  if (jar.get(TRACKING_COOKIE)?.value !== trackingId) return null; // only the browser holding the draft cookie may edit
  const { data: a } = await createAdminClient().from("applications").select("*").eq("tracking_id", trackingId).maybeSingle();
  if (!a) return null;
  if (a.status !== "DRAFT" && !allowSubmitted) return null;
  return draftFromRow(a);
}

const expired = (): ActionResult => ({ ok: false, error: "This browser no longer holds your draft (cookies were cleared or blocked). Open Resume application, enter your tracking ID and email, and continue where you left off." });

async function bump(id: string, step: number) {
  await createAdminClient().from("applications").update({ current_step: step }).eq("id", id).lt("current_step", step);
}

async function programOf(applicationId: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("applications").select("programs(code, level, eligibility_criteria)").eq("id", applicationId).single();
  return (data?.programs ?? null) as { code: string; level: string; eligibility_criteria: Json } | null;
}

/** Documents this draft needs, given the programme and what the applicant declared. */
function docsFor(level: string, d: DraftState) {
  return docTypesFor({
    programLevel: level,
    category: d.applicant.category,
    pwd: !!d.applicant.pwd,
    academics: d.academic_history.map((h) => ({ level: h.level, status: h.status })),
    tests: d.entrance_tests,
    hasWorkExperience: d.work_experience.length > 0,
  });
}

/* ------------------------------------------------------------------ step 1: program & batch */
export async function startDraft(programCode: string, batchId: string): Promise<ActionResult> {
  const parsed = z.object({ programCode: z.string().min(1).max(20), batchId: z.string().uuid() }).safeParse({ programCode, batchId });
  if (!parsed.success) return { ok: false, error: "Choose a batch to continue." };
  const admin = createAdminClient();
  const { data: program } = await admin.from("programs").select("id").eq("code", parsed.data.programCode).eq("active", true).maybeSingle();
  if (!program) return { ok: false, error: "Programme not found." };
  const { data: batch } = await admin.from("batches").select("id").eq("id", parsed.data.batchId).eq("program_id", program.id).maybeSingle();
  if (!batch) return { ok: false, error: "That batch is not open for this programme." };

  const jar = await cookies();
  const existingTid = jar.get(TRACKING_COOKIE)?.value;
  if (existingTid) {
    const { data: existing } = await admin.from("applications").select("id, program_id, status").eq("tracking_id", existingTid).maybeSingle();
    if (existing && existing.status === "DRAFT" && existing.program_id === program.id) {
      await admin.from("applications").update({ batch_id: batch.id }).eq("id", existing.id);
      await bump(existing.id, 2);
      const draft = await loadDraft(existingTid);
      return draft ? { ok: true, draft } : expired();
    }
  }
  const { data: created, error } = await admin.from("applications").insert({ program_id: program.id, batch_id: batch.id, status: "DRAFT", current_step: 2 }).select("tracking_id, id").single();
  if (error || !created) return { ok: false, error: error?.message ?? "Could not start the application." };
  jar.set(TRACKING_COOKIE, created.tracking_id, await applyCookieOpts());
  await logActivity("application.draft_started", "application", created.id, { program: programCode, tracking_id: created.tracking_id }, { system: true });
  const { data: row } = await admin.from("applications").select("*").eq("id", created.id).single();
  return row ? { ok: true, draft: await draftFromRow(row) } : expired();
}

/* ------------------------------------------------------------------ step 2: Aadhaar eKYC through DigiLocker (mandatory) */
const kycSimSchema = z
  .object({
    name: z.string().trim().min(3, "Enter the name as on Aadhaar").max(120),
    dob: z.string().refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d) < new Date(), "Enter a valid date of birth"),
    gender: z.enum(["female", "male", "other"]),
    careOf: z.string().trim().max(120).optional(),
    address: z.object({ line1: z.string().trim().min(3).max(200), line2: z.string().trim().max(200).optional(), city: z.string().trim().min(2).max(80), state: z.string().trim().min(2).max(80), pincode: z.string().trim().regex(/^\d{6}$/, "PIN code must be 6 digits") }),
    abcId: z.string().trim().regex(/^(\d{12})?$/, "The simulated ABC ID must be 12 digits").optional(),
  })
  .optional();

export async function startKyc(trackingId: string, mobile: string, simulate?: unknown): Promise<ActionResult<{ verificationRef: string; redirectUrl?: string }>> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const m = z.string().trim().regex(/^[6-9]\d{9}$/, "Enter the 10-digit mobile number linked to your Aadhaar").safeParse(mobile);
  if (!m.success) return { ok: false, error: m.error.issues[0].message };
  const sim = kycSimSchema.safeParse(simulate);
  if (!sim.success) return { ok: false, error: sim.error.issues[0]?.message ?? "Check the simulated Aadhaar details" };
  const adapters = await getAdapters();
  try {
    const r = await adapters.identity.startVerification({ applicationId: draft.id, mobile: m.data, simulate: sim.data });
    // Provider state (PKCE verifier etc.) is kept in the DB, not in this instance's memory: the callback may land elsewhere.
    await saveIdentitySession(r.verificationRef, draft.id, adapters.identity.name ?? "mock", r.state);
    // Pre-fill the contact mobile with the Aadhaar-linked one (still verified separately by SMS OTP in the next step).
    if (!draft.mobile) await createAdminClient().from("applications").update({ mobile: m.data }).eq("id", draft.id);
    await logActivity("application.identity_started", "application", draft.id, { ref: r.verificationRef, provider: adapters.identity.name ?? "unknown" }, { system: true });
    return { ok: true, draft, data: { verificationRef: r.verificationRef, redirectUrl: r.redirectUrl } };
  } catch (e) {
    return { ok: false, error: "DigiLocker is not reachable right now: " + (e as Error).message };
  }
}

export async function confirmKyc(trackingId: string, verificationRef: string, otp: string): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const parsed = z.object({ verificationRef: z.string().min(4), otp: z.string().regex(/^\d{6}$/) }).safeParse({ verificationRef, otp: otp.trim() });
  if (!parsed.success) return { ok: false, error: "Enter the 6-digit OTP sent to your Aadhaar-linked mobile." };
  const state = await loadIdentitySession(parsed.data.verificationRef, draft.id);
  if (!state) return { ok: false, error: "This DigiLocker session has expired. Click “Change mobile / start again” and verify again." };
  const adapters = await getAdapters();
  const r = await adapters.identity.confirmOtp({ ...parsed.data, state });
  if (!r.verified) return { ok: false, error: r.reason ? `Aadhaar verification failed: ${r.reason}.` : "Aadhaar verification failed." };
  await dropIdentitySession(parsed.data.verificationRef);
  try {
    await applyKyc({ id: draft.id, applicant: draft.applicant }, r, adapters.identity.name === "digilocker" ? "digilocker" : "digilocker-mock");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next } : expired();
}

/* ------------------------------------------------------------------ step 3: personal details + contact OTPs */
const addressSchema = z.object({
  line1: z.string().trim().min(3, "Enter the address (house / street)").max(200),
  line2: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().min(2, "City / district is required").max(80),
  state: z.string().trim().min(2, "State is required").max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, "PIN code must be 6 digits"),
  country: z.string().trim().max(60).optional().default("India"),
});
const nameField = (label: string) => z.string().trim().min(2, `Enter ${label}`).max(120).regex(/^[A-Za-z .'-]+$/, `${label[0].toUpperCase() + label.slice(1)} can contain letters, spaces, . ' and - only`);

const personalSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email").transform((s) => s.toLowerCase()),
    mobile: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number"),
    alt_mobile: z.string().trim().regex(/^([6-9]\d{9})?$/, "Alternate mobile must be 10 digits").optional().default(""),
    father_name: nameField("father's name"),
    mother_name: nameField("mother's name"),
    guardian_name: z.string().trim().max(120).optional().default(""),
    category: z.enum(["GEN", "EWS", "OBC", "SC", "ST"]),
    pwd: z.boolean(),
    pwd_type: z.string().trim().max(80).optional().default(""),
    pwd_percent: z.string().trim().regex(/^(\d{1,3})?$/, "Disability % must be a number").optional().default(""),
    nationality: z.enum(["Indian", "Foreign national", "NRI", "OCI"]),
    religion: z.string().trim().max(40).optional().default(""),
    marital_status: z.enum(["single", "married", "other"]),
    mother_tongue: z.string().trim().max(40).optional().default(""),
    blood_group: z.string().trim().max(5).optional().default(""),
    domicile_state: z.string().refine((s) => (INDIAN_STATES as readonly string[]).includes(s) || s === "Outside India", "Choose your state of domicile"),
    area: z.enum(["urban", "rural"]),
    employment_status: z.enum(["employed", "self_employed", "not_employed", "student"]),
    permanent_address: addressSchema,
    same_address: z.boolean(),
    address: addressSchema.optional(),
  })
  .superRefine((d, ctx) => {
    if (d.pwd && !d.pwd_type) ctx.addIssue({ code: "custom", message: "Choose the type of disability", path: ["pwd_type"] });
    if (!d.same_address && !d.address) ctx.addIssue({ code: "custom", message: "Enter the correspondence address", path: ["address"] });
  });

export async function savePersonal(trackingId: string, input: unknown): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  if (!draft.aadhaar_verified) return { ok: false, error: "Verify your Aadhaar through DigiLocker first (step 2)." };
  const parsed = personalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the highlighted fields" };
  const d = parsed.data;
  // Name, DOB and gender are locked to the DigiLocker eKYC record; the permanent address starts from Aadhaar but may be updated.
  const k = draft.kyc;
  const applicant = {
    ...draft.applicant,
    ...d,
    full_name: k?.name ?? draft.applicant.full_name,
    dob: k?.dob ?? draft.applicant.dob,
    gender: k?.gender ?? draft.applicant.gender,
    address: d.same_address ? d.permanent_address : d.address!,
    pwd_type: d.pwd ? d.pwd_type : "",
    pwd_percent: d.pwd ? d.pwd_percent : "",
  };
  const patch: TablesUpdate<"applications"> = { applicant: applicant as unknown as Json, email: d.email, mobile: d.mobile };
  if (draft.email !== d.email) patch.email_verified_at = null;
  if (draft.mobile !== d.mobile) patch.mobile_verified_at = null;
  const { error } = await createAdminClient().from("applications").update(patch).eq("id", draft.id);
  if (error) return { ok: false, error: error.message };
  await logActivity("application.personal_saved", "application", draft.id, {}, { system: true });
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next } : expired();
}

export async function sendContactOtp(trackingId: string, channel: "email" | "sms"): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const target = channel === "email" ? draft.email : draft.mobile;
  if (!target || !draft.applicant.father_name) return { ok: false, error: "Save your details first." };
  try {
    await issueOtp(target, channel, "apply_" + channel, "SSU Admissions");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  await logActivity("application.otp_sent", "application", draft.id, { channel }, { system: true });
  return { ok: true, draft };
}

export async function verifyContactOtp(trackingId: string, channel: "email" | "sms", code: string): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const parsed = z.string().regex(/^\d{6}$/).safeParse(code.trim());
  if (!parsed.success) return { ok: false, error: "Enter the 6-digit code." };
  const target = channel === "email" ? draft.email : draft.mobile;
  if (!target) return { ok: false, error: "Save your details first." };
  const check = await checkOtpCode(target, channel, parsed.data, "apply_" + channel);
  if (!check.ok) return { ok: false, error: otpMessage(check) };
  const admin = createAdminClient();
  await admin.from("applications").update(channel === "email" ? { email_verified_at: new Date().toISOString() } : { mobile_verified_at: new Date().toISOString() }).eq("id", draft.id);
  const next = await loadDraft(trackingId);
  if (next && next.email_verified_at && next.mobile_verified_at) await bump(draft.id, 4);
  await logActivity("application.contact_verified", "application", draft.id, { channel }, { system: true });
  const after = await loadDraft(trackingId);
  return after ? { ok: true, draft: after } : expired();
}

/* ------------------------------------------------------------------ step 4: academics, entrance tests, work experience */
const thisYear = new Date().getFullYear();
const yearField = z.string().trim().regex(/^\d{4}$/, "Year must be 4 digits").refine((y) => +y >= 1960 && +y <= thisYear + 1, "Check the year");
const academicRow = z
  .object({
    level: z.enum(["10th", "12th", "graduation", "post_graduation"]),
    status: z.enum(["passed", "appearing"]).default("passed"),
    board: z.string().trim().max(120),
    institution: z.string().trim().max(160).optional().default(""),
    stream: z.string().trim().max(80).optional().default(""),
    year: z.string().trim(),
    score_type: z.enum(["percentage", "cgpa"]).default("percentage"),
    percentage: z.string().trim().optional().default(""),
    cgpa: z.string().trim().optional().default(""),
    cgpa_scale: z.enum(["10", "7", "5", "4"]).optional().default("10"),
    mode: z.enum(["regular", "distance", "online"]).optional().default("regular"),
    roll_no: z.string().trim().max(30).optional().default(""),
  });
const testRow = z.object({
  test: z.string().trim().min(2).max(20),
  test_other: z.string().trim().max(60).optional().default(""),
  year: yearField,
  roll_no: z.string().trim().max(30).optional().default(""),
  score: z.string().trim().max(12).optional().default(""),
  percentile: z.string().trim().regex(/^(\d{1,3}(\.\d{1,4})?)?$/, "Percentile must be a number").optional().default(""),
});
const workRow = z.object({
  organisation: z.string().trim().min(2, "Enter the organisation").max(120),
  designation: z.string().trim().min(2, "Enter the designation").max(80),
  sector: z.string().trim().max(60).optional().default(""),
  from: z.string().regex(/^\d{4}-\d{2}$/, "Choose the start month"),
  to: z.string().regex(/^(\d{4}-\d{2})?$/).optional().default(""),
  current: z.boolean().optional().default(false),
});
const academicsSchema = z.object({
  rows: z.array(academicRow).min(2),
  tests: z.array(testRow).max(6).default([]),
  no_entrance_test: z.boolean().default(false),
  work: z.array(workRow).max(8).default([]),
  subjects_confirmed: z.boolean().optional(),
});

const LABEL: Record<string, string> = { "10th": "Class 10", "12th": "Class 12", graduation: "Graduation", post_graduation: "Post-graduation" };

export async function saveAcademics(trackingId: string, input: unknown): Promise<ActionResult<Eligibility>> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const parsed = academicsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the academic details" };
  const prog = await programOf(draft.id);
  if (!prog) return { ok: false, error: "Programme not found." };
  const pg = prog.level === "PG";
  const rows: AcademicRow[] = [];
  for (const r of parsed.data.rows) {
    const filled = r.board || r.year || r.percentage || r.cgpa || r.institution;
    const required = r.level === "10th" || r.level === "12th" || (pg && r.level === "graduation");
    if (!filled && !required) continue;
    const name = LABEL[r.level];
    if (!r.board) return { ok: false, error: `${name}: enter the board / university.` };
    if (r.level !== "10th" && r.level !== "12th" && !r.stream) return { ok: false, error: `${name}: enter the degree / programme name.` };
    const y = yearField.safeParse(r.year);
    if (!y.success) return { ok: false, error: `${name}: ${y.error.issues[0].message.toLowerCase()} of passing.` };
    let pct = "";
    if (r.status === "passed" || r.percentage || r.cgpa) {
      if (r.score_type === "cgpa") {
        const c = Number(r.cgpa), s = Number(r.cgpa_scale);
        if (!c || c > s) return { ok: false, error: `${name}: enter a CGPA between 0 and ${s}.` };
        pct = String(cgpaToPercent(c, s));
      } else {
        const p = Number(r.percentage);
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(r.percentage) || p <= 0 || p > 100) return { ok: false, error: `${name}: enter the percentage (0–100).` };
        pct = r.percentage;
      }
    }
    if (r.status === "appearing" && r.level !== "graduation" && r.level !== "post_graduation") return { ok: false, error: `${name} must be passed to apply.` };
    rows.push({ ...r, percentage: pct });
  }
  for (const lvl of pg ? (["10th", "12th", "graduation"] as const) : (["10th", "12th"] as const)) {
    if (!rows.some((x) => x.level === lvl)) return { ok: false, error: `Enter your ${LABEL[lvl]} details.` };
  }
  const years = Object.fromEntries(rows.map((r) => [r.level, +r.year]));
  if (years["12th"] && years["10th"] && years["12th"] < years["10th"] + 1) return { ok: false, error: "Class 12 year must be after the Class 10 year." };
  if (years.graduation && years["12th"] && years.graduation < years["12th"] + 2) return { ok: false, error: "Graduation year must be at least two years after Class 12." };

  const allowed = new Set(testsFor(prog.code, prog.level).map((t) => t.code));
  const tests = parsed.data.no_entrance_test ? [] : parsed.data.tests.filter((t) => t.test);
  for (const t of tests) {
    if (!allowed.has(t.test)) return { ok: false, error: `${t.test} is not an accepted test for this programme.` };
    if (t.test === "OTHER" && !t.test_other) return { ok: false, error: "Name the other entrance test." };
    if (!t.score && !t.percentile) return { ok: false, error: `${t.test === "OTHER" ? t.test_other : t.test}: enter your score, percentile or rank.` };
  }
  if (!parsed.data.no_entrance_test && tests.length === 0) return { ok: false, error: "Add the national / state test you have cleared, or tick “I have not taken an entrance test”." };
  if (new Set(tests.map((t) => t.test + t.test_other)).size !== tests.length) return { ok: false, error: "Each entrance test can be added once." };

  const work = parsed.data.work.map((w) => ({ ...w, to: w.current ? "" : w.to }));
  for (const w of work) if (!w.current && (!w.to || w.to < w.from)) return { ok: false, error: `${w.organisation}: choose an end month after the start month, or tick “currently working”.` };

  const criteria = prog.eligibility_criteria;
  const needsSubjects = Array.isArray((criteria as Record<string, unknown> | null)?.required_subjects);
  const eligibility = checkEligibility(criteria ?? null, rows, prog.level, needsSubjects ? { subjectsConfirmed: !!parsed.data.subjects_confirmed } : {});
  const applicant = { ...draft.applicant, no_entrance_test: parsed.data.no_entrance_test, subjects_confirmed: needsSubjects ? !!parsed.data.subjects_confirmed : undefined };
  const { error } = await createAdminClient()
    .from("applications")
    .update({ academic_history: rows as unknown as Json, entrance_tests: tests as unknown as Json, work_experience: work as unknown as Json, eligibility_check: eligibility as unknown as Json, applicant: applicant as unknown as Json })
    .eq("id", draft.id);
  if (error) return { ok: false, error: error.message };
  await bump(draft.id, 5);
  await logActivity("application.academics_saved", "application", draft.id, { eligible: eligibility.ok, tests: tests.map((t) => t.test) }, { system: true });
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next, data: eligibility } : expired();
}

/* ------------------------------------------------------------------ step 5: ABC / APAAR ID (mandatory, UGC) */
export async function saveAbcId(trackingId: string, abcId: string, confirmed: boolean): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const id = String(abcId ?? "").replace(/\D/g, "");
  if (!ABC_ID_RE.test(id)) return { ok: false, error: "Your ABC / APAAR ID has 12 digits. Create one on DigiLocker or abc.gov.in using the steps shown." };
  if (/^(\d)\1{11}$/.test(id) || id === "123456789012") return { ok: false, error: "That does not look like a real ABC / APAAR ID. Copy it from your ABC ID card in DigiLocker." };
  if (!confirmed) return { ok: false, error: "Confirm that this ABC / APAAR ID is your own." };
  const admin = createAdminClient();
  const { data: clash } = await admin.from("applications").select("tracking_id, email").eq("abc_id", id).neq("id", draft.id).not("status", "in", "(DRAFT,REJECTED,WITHDRAWN)").limit(1).maybeSingle();
  if (clash && clash.email?.toLowerCase() !== draft.email?.toLowerCase()) return { ok: false, error: "This ABC / APAAR ID is already used on another application. Check the number, or contact admissions if it is yours." };
  const { error } = await admin.from("applications").update({ abc_id: id }).eq("id", draft.id);
  if (error) return { ok: false, error: error.message };
  await bump(draft.id, 6);
  await logActivity("application.abc_saved", "application", draft.id, {}, { system: true });
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next } : expired();
}

/* ------------------------------------------------------------------ step 6: documents (upload is a route handler) */
export async function removeDocument(trackingId: string, documentId: string): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const admin = createAdminClient();
  const doc = draft.documents.find((d) => d.id === documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  await admin.storage.from("application-docs").remove([doc.file_ref]);
  await admin.from("application_documents").delete().eq("id", documentId).eq("application_id", draft.id);
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next } : expired();
}

export async function documentsDone(trackingId: string): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  const prog = await programOf(draft.id);
  const missing = docsFor(prog?.level ?? "UG", draft).filter((d) => d.required && !draft.documents.some((x) => x.type === d.type));
  if (missing.length) return { ok: false, error: `Upload: ${missing.map((m) => m.label).join(", ")}` };
  await bump(draft.id, 7);
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next } : expired();
}

/* ------------------------------------------------------------------ step 7: declaration + consent */
export async function acceptConsent(trackingId: string, version: string, accepted: boolean): Promise<ActionResult> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  if (!accepted) return { ok: false, error: "You must accept the declaration and consent to continue." };
  await createAdminClient().from("applications").update({ consent_accepted_at: new Date().toISOString(), privacy_version: version }).eq("id", draft.id);
  await bump(draft.id, 8);
  await logActivity("application.consent_accepted", "application", draft.id, { version }, { system: true });
  const next = await loadDraft(trackingId);
  return next ? { ok: true, draft: next } : expired();
}

/* ------------------------------------------------------------------ step 8: submit */
export async function submitApplication(trackingId: string, captcha: string): Promise<ActionResult<{ trackingId: string }>> {
  const draft = await loadDraft(trackingId);
  if (!draft) return expired();
  if (!(await verifyCaptcha(captcha))) return { ok: false, error: "Please complete the CAPTCHA." };
  if (!draft.batch_id) return { ok: false, error: "Choose a batch (step 1)." };
  if (!draft.aadhaar_verified) return { ok: false, error: "Verify your Aadhaar through DigiLocker (step 2)." };
  if (!draft.applicant.father_name || !draft.email_verified_at || !draft.mobile_verified_at) return { ok: false, error: "Complete personal details and verify your email and mobile (step 3)." };
  if (draft.academic_history.length < 2) return { ok: false, error: "Add your academic details (step 4)." };
  if (!draft.abc_id) return { ok: false, error: "Enter your ABC / APAAR ID (step 5)." };
  const prog = await programOf(draft.id);
  const missing = docsFor(prog?.level ?? "UG", draft).filter((d) => d.required && !draft.documents.some((x) => x.type === d.type));
  if (missing.length) return { ok: false, error: `Missing documents (step 6): ${missing.map((m) => m.label).join(", ")}` };
  if (!draft.consent_accepted_at) return { ok: false, error: "Accept the declaration and consent (step 7)." };

  const admin = createAdminClient();
  const userId = await ensureApplicantUser(draft.email!, draft.applicant.full_name ?? "", draft.mobile);
  const { error } = await admin.from("applications").update({ user_id: userId, submitted_at: new Date().toISOString(), current_step: 9 }).eq("id", draft.id);
  if (error) return { ok: false, error: error.message };
  const { error: tErr } = await admin.rpc("transition_application", { p_application_id: draft.id, p_to: "APPLICANT", p_reason: "Application submitted online", p_actor: userId ?? undefined });
  if (tErr) return { ok: false, error: tErr.message };

  const { data: p } = await admin.from("applications").select("programs(name, code)").eq("id", draft.id).single();
  const programName = (p?.programs as { name: string } | null)?.name ?? "";
  await notify({
    userId,
    email: draft.email,
    mobile: draft.mobile,
    templateKey: "application_submitted",
    title: "Application received",
    body: `Dear ${draft.applicant.full_name}, your application ${draft.tracking_id} for ${programName} has been received. Track it anytime at /apply/status.`,
    link: `/apply/status/${draft.tracking_id}`,
    vars: { name: draft.applicant.full_name ?? "", tracking_id: draft.tracking_id, program: programName },
  });
  await logActivity("application.submitted", "application", draft.id, { tracking_id: draft.tracking_id }, { userId: userId ?? undefined, system: !userId });
  const jar = await cookies();
  jar.set(STATUS_COOKIE_PREFIX + draft.tracking_id, "1", await applyCookieOpts());
  const after = await loadDraft(trackingId, true);
  return { ok: true, draft: after ?? draft, data: { trackingId: draft.tracking_id } };
}

/** Clear the draft cookie (start a fresh application). */
export async function discardDraftCookie() {
  (await cookies()).delete(TRACKING_COOKIE);
}
