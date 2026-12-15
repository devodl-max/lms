import "server-only";
import { cookies, headers } from "next/headers";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { getAdapters } from "@/lib/adapters-safe";
import { notifyUser } from "@/lib/notify";
import type { Json, Tables } from "@/lib/db/types";

/* ------------------------------------------------------------------ constants */
export const CONSENT_VERSION = "1.0";
export const TRACKING_COOKIE = "ssu_apply_tid";
export const STATUS_COOKIE_PREFIX = "ssu_track_";
export const APPLICATION_STEPS = ["Program", "Aadhaar (DigiLocker)", "Personal", "Academics", "ABC / APAAR ID", "Documents", "Consent", "Review"] as const;
export const STATUS_FLOW = ["APPLICANT", "VERIFIED", "SHORTLISTED", "FEE_PAID", "ENROLLED"] as const;

/**
 * Cookie options for the draft / tracker cookies. `secure` follows the actual request scheme: a Secure cookie set over
 * plain http (production build served on http://localhost, a LAN IP or a non-TLS proxy) is dropped by Safari/Firefox,
 * so every wizard step failed with "draft is not open in this browser" and sent applicants to Resume.
 */
export async function applyCookieOpts() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const secure = proto ? proto === "https" : (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://");
  return { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 24 * 30, secure };
}

/* ------------------------------------------------------------------ types */
export type { AcademicRow, Eligibility } from "@/lib/eligibility";
import type { AcademicRow, Eligibility } from "@/lib/eligibility";
export type Address = { line1: string; line2?: string; city: string; state: string; pincode: string; country?: string };
export type ApplicantDetails = {
  /** Name, DOB and gender come from DigiLocker eKYC and cannot be edited by the applicant. */
  full_name: string; dob: string; gender: string;
  email: string; mobile: string; alt_mobile?: string;
  father_name: string; mother_name: string; guardian_name?: string;
  category: string; pwd: boolean; pwd_type?: string; pwd_percent?: string;
  nationality: string; religion?: string; marital_status: string; mother_tongue?: string; blood_group?: string;
  domicile_state: string; area?: string; employment_status: string;
  /** Permanent address (from Aadhaar) and correspondence address. `address` is the correspondence address. */
  permanent_address: Address; same_address: boolean; address: Address;
  subjects_confirmed?: boolean;
  no_entrance_test?: boolean;
};
export type EntranceTestRow = { test: string; test_other?: string; year: string; roll_no?: string; score?: string; percentile?: string };
export type WorkRow = { organisation: string; designation: string; sector?: string; from: string; to?: string; current?: boolean };
/** What DigiLocker eKYC returned (no Aadhaar number). */
export type KycRecord = { source: string; verified_at: string; name_match: boolean; name: string; dob: string; gender: string; care_of?: string; address: Address; /** ABC / APAAR ID found in DigiLocker issued documents. */ abc_id?: string };
export type FeeInstalment = { no: number; label: string; amount: number; dueDays: number; currency: string; lines: { name: string; amount: number }[] };

/* ------------------------------------------------------------------ fee structure */
type Obj = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) || 0 : 0);
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

/**
 * Reads the first instalment from `programs.fee_structure`.
 * Accepted shapes: {currency, instalments:[{no,label,amount,due_days,heads:[{name,amount}]}]} or {total}/{amount}.
 * Falls back to `fee_heads` rows (instalment_no = 1) when the JSON has no instalments.
 */
export function firstInstalment(feeStructure: Json | null, feeHeads: Pick<Tables<"fee_heads">, "name" | "amount" | "instalment_no" | "due_days">[] = []): FeeInstalment | null {
  const fs = obj(feeStructure);
  const currency = typeof fs.currency === "string" ? fs.currency : "INR";
  const insts = Array.isArray(fs.instalments) ? (fs.instalments as unknown[]).map(obj) : [];
  if (insts.length) {
    const first = insts.find((i) => num(i.no) === 1) ?? insts[0];
    const heads = Array.isArray(first.heads) ? (first.heads as unknown[]).map(obj) : Array.isArray(first.items) ? (first.items as unknown[]).map(obj) : [];
    const lines = heads.map((h) => ({ name: String(h.name ?? h.label ?? "Fee"), amount: num(h.amount) }));
    const amount = num(first.amount) || lines.reduce((s, l) => s + l.amount, 0);
    return { no: num(first.no) || 1, label: String(first.label ?? "First instalment"), amount, dueDays: num(first.due_days ?? first.dueDays) || 15, currency, lines: lines.length ? lines : [{ name: "Programme fee (instalment 1)", amount }] };
  }
  const heads = feeHeads.filter((h) => (h.instalment_no ?? 1) === 1);
  if (heads.length) {
    const lines = heads.map((h) => ({ name: h.name, amount: num(h.amount) }));
    return { no: 1, label: "First instalment", amount: lines.reduce((s, l) => s + l.amount, 0), dueDays: heads[0].due_days ?? 15, currency, lines };
  }
  const total = num(fs.total ?? fs.amount ?? fs.first_instalment);
  if (total > 0) return { no: 1, label: "First instalment", amount: total, dueDays: 15, currency, lines: [{ name: "Programme fee", amount: total }] };
  return null;
}

/* ------------------------------------------------------------------ eligibility */
export { checkEligibility, eligibilitySummary, normalizeCriteria } from "@/lib/eligibility";

/* ------------------------------------------------------------------ consent & policy docs */
const BUILTIN_CONSENT = `**Declaration and consent — Sri Sri University Online & Distance Learning (v${CONSENT_VERSION})**

I, the applicant, declare that the information and documents I have provided are true and complete. I understand that any false statement may lead to cancellation of my admission or degree.

By accepting, I give my free, specific and informed consent to Sri Sri University (Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006) to:

- verify my identity, eligibility and uploaded documents, and create my student record and enrolment ID;
- verify my Aadhaar through DigiLocker or a licensed KYC provider — only a verification token and a "verified" flag are stored, never my Aadhaar number;
- contact me by SMS, email, dashboard notification and web push about my application, fees, classes, examinations and results;
- record my learning activity, attendance, assessments and proctored examination sessions (retained for at least five years as required by UGC);
- store my data on servers located in India (AWS Mumbai region via Supabase) as described in the Privacy Policy and Server Location Statement.

I may withdraw consent or request a copy of my data at any time from **Account → Privacy** or by writing to the Data Protection Officer, CDOE.`;

/** Reads a compliance document by slug from the DB, else null. */
export async function getPolicyDoc(slug: string): Promise<{ title: string; body_md: string; version: string; effective_from: string | null; source: "db" | "file" | "builtin" } | null> {
  try {
    const { data } = await createAdminClient().from("compliance_documents").select("title, body_md, version, effective_from").eq("slug", slug).maybeSingle();
    if (data?.body_md) return { title: data.title, body_md: data.body_md, version: data.version, effective_from: data.effective_from, source: "db" };
  } catch {
    /* DB unavailable */
  }
  // Policies are seeded into compliance_documents. No filesystem fallback: paths above the app root make the
  // bundler trace the whole monorepo (routes hang while compiling) and docs/ is not deployed to Vercel.
  return null;
}

export async function getConsentText(): Promise<{ version: string; body_md: string; source: string }> {
  const doc = await getPolicyDoc("student-consent-text");
  if (doc) {
    // The file version embeds the consent text as a blockquote inside section 2; extract it when present.
    const m = /## 2\.[^\n]*\n([\s\S]*?)(?=\n## 3\.|$)/.exec(doc.body_md);
    const body = (m?.[1] ?? doc.body_md).split("\n").map((l) => l.replace(/^>\s?/, "")).join("\n").trim();
    return { version: doc.version || CONSENT_VERSION, body_md: body, source: doc.source };
  }
  return { version: CONSENT_VERSION, body_md: BUILTIN_CONSENT, source: "builtin" };
}

/* ------------------------------------------------------------------ notifications */
export type NotifyInput = { userId?: string | null; email?: string | null; mobile?: string | null; templateKey: string; title: string; body: string; link?: string; vars?: Record<string, string | number>; channels?: ("dashboard" | "email" | "sms")[] };

function fill(tpl: string, vars: Record<string, string | number>) {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(vars[k] ?? ""));
}

/**
 * Unified notification for the admission flow. With a user id it delegates to `notifyUser` (templates, dashboard row,
 * email/SMS via adapters). Before an auth user exists (draft stage) it emails/SMSes the applicant directly.
 */
export async function notify(input: NotifyInput) {
  const vars = { ...(input.vars ?? {}), title: input.title, body: input.body };
  if (input.userId) {
    try {
      await notifyUser({ userId: input.userId, templateKey: input.templateKey, vars, link: input.link, channels: input.channels });
      return;
    } catch (e) {
      console.warn("[notify] notifyUser failed, falling back to direct send:", (e as Error).message);
    }
  }
  const admin = createAdminClient();
  let title = input.title, body = input.body, sms: string | null = null;
  let channels: string[] = input.channels ?? ["dashboard", "email", "sms"];
  try {
    const { data: t } = await admin.from("notification_templates").select("subject, body, sms, channels").eq("key", input.templateKey).maybeSingle();
    if (t) {
      title = fill(t.subject, vars) || title;
      body = fill(t.body, vars) || body;
      sms = t.sms ? fill(t.sms, vars) : null;
      if (!input.channels) channels = t.channels;
    }
  } catch {
    /* templates optional */
  }
  const adapters = await getAdapters();
  if (input.email && channels.includes("email")) {
    try { await adapters.email.send({ to: input.email, subject: title, text: body + (input.link ? `

${process.env.NEXT_PUBLIC_APP_URL ?? ""}${input.link}` : "") }); } catch { /* best effort */ }
  }
  if (input.mobile && channels.includes("sms")) {
    try { await adapters.sms.send({ to: input.mobile, text: sms ?? `${title}. ${body}`.slice(0, 300) }); } catch { /* best effort */ }
  }
}

/* ------------------------------------------------------------------ tracking access */
/** The draft tracking id stored in a cookie by the wizard. */
export async function getDraftTrackingId() {
  return (await cookies()).get(TRACKING_COOKIE)?.value ?? null;
}

/** May the current visitor see the tracker for this application? (verified via status form cookie, draft cookie, or signed-in owner/staff) */
export async function canViewTracking(trackingId: string, application?: { user_id: string | null; email: string | null } | null) {
  const jar = await cookies();
  if (jar.get(STATUS_COOKIE_PREFIX + trackingId)?.value === "1") return true;
  if (jar.get(TRACKING_COOKIE)?.value === trackingId) return true;
  const user = await getSessionUser();
  if (!user) return false;
  if (user.roles.some((r) => ["admin", "super_admin"].includes(r))) return true;
  if (application && (application.user_id === user.id || (application.email && user.email && application.email.toLowerCase() === user.email.toLowerCase()))) return true;
  return false;
}

/* ------------------------------------------------------------------ tracker data */
export type TrackerData = {
  application: Tables<"applications">;
  program: Pick<Tables<"programs">, "id" | "code" | "name" | "level" | "fee_structure" | "duration_semesters">;
  batch: Pick<Tables<"batches">, "id" | "intake_label" | "start_date"> | null;
  documents: Tables<"application_documents">[];
  transitions: Pick<Tables<"status_transitions">, "from_status" | "to_status" | "reason" | "created_at">[];
  invoice: Tables<"invoices"> | null;
  payment: Tables<"payments"> | null;
  enrolment: Pick<Tables<"enrolments">, "id" | "enrolment_id" | "status" | "id_card_ref"> | null;
  fee: FeeInstalment | null;
};

export async function loadTracker(trackingId: string): Promise<TrackerData | null> {
  const admin = createAdminClient();
  const { data: application } = await admin.from("applications").select("*").eq("tracking_id", trackingId).maybeSingle();
  if (!application) return null;
  const [{ data: program }, { data: batch }, { data: documents }, { data: transitions }, { data: invoice }, { data: enrolment }, { data: feeHeads }] = await Promise.all([
    admin.from("programs").select("id, code, name, level, fee_structure, duration_semesters").eq("id", application.program_id).single(),
    application.batch_id ? admin.from("batches").select("id, intake_label, start_date").eq("id", application.batch_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("application_documents").select("*").eq("application_id", application.id).order("created_at"),
    admin.from("status_transitions").select("from_status, to_status, reason, created_at").eq("entity_type", "application").eq("entity_id", application.id).order("created_at"),
    admin.from("invoices").select("*").eq("application_id", application.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("enrolments").select("id, enrolment_id, status, id_card_ref").eq("application_id", application.id).maybeSingle(),
    admin.from("fee_heads").select("name, amount, instalment_no, due_days").eq("program_id", application.program_id),
  ]);
  if (!program) return null;
  let payment: Tables<"payments"> | null = null;
  if (invoice) {
    const { data } = await admin.from("payments").select("*").eq("invoice_id", invoice.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    payment = data ?? null;
  }
  return { application, program, batch: batch ?? null, documents: documents ?? [], transitions: transitions ?? [], invoice: invoice ?? null, payment, enrolment: enrolment ?? null, fee: firstInstalment(program.fee_structure, feeHeads ?? []) };
}

/** Ensure an auth user + applicant profile exists for this email; returns the user id. */
export async function ensureApplicantUser(email: string, fullName: string, mobile?: string | null): Promise<string | null> {
  const admin = createAdminClient();
  const lower = email.toLowerCase();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", lower).maybeSingle();
  if (existing) return existing.id;
  const password = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("") + "Aa1!";
  const { data, error } = await admin.auth.admin.createUser({ email: lower, password, email_confirm: true, user_metadata: { full_name: fullName }, phone: undefined });
  if (error || !data.user) {
    const { data: again } = await admin.from("profiles").select("id").eq("email", lower).maybeSingle();
    return again?.id ?? null;
  }
  // The DB trigger creates the profile; make sure the role + mobile are right.
  await admin.from("profiles").upsert({ id: data.user.id, email: lower, full_name: fullName, roles: ["applicant"], mobile: mobile ?? null }, { onConflict: "id" });
  return data.user.id;
}
