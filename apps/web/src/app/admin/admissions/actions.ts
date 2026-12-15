"use server";
import { completeEnrolment } from "@/lib/enrolment";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { addDays } from "date-fns";
import { logActivity } from "@/lib/auth";
import type { Database, Tables } from "@/lib/db/types";
import { adminCtx, applicantName, fail, ok, parseFeeStructure, randomPassword, type ActionResult } from "../_components/p1-lib";
import { nextInvoiceNo, nextReceiptNo } from "@/lib/numbering";
import { notify } from "../_components/p1-notify";

type AppStatus = Database["public"]["Enums"]["application_status"];
type Db = ReturnType<typeof import("@/lib/supabase/server").createAdminClient>;

const uuid = z.string().uuid();

async function loadApp(db: Db, id: string) {
  const { data, error } = await db.from("applications").select("*, programs(id, code, name, fee_structure), batches(id, intake_label, start_date)").eq("id", id).maybeSingle();
  if (error || !data) throw new Error(error?.message ?? "Application not found");
  return data;
}

/** Ensures the applicant has an auth user (needed for invoices / notifications). Creates one with a random password if missing. */
async function ensureApplicantUser(db: Db, app: Tables<"applications">): Promise<string | null> {
  if (app.user_id) return app.user_id;
  const email = app.email ?? (app.applicant as { email?: string } | null)?.email;
  if (!email) return null;
  const name = applicantName(app.applicant);
  let userId: string | null = null;
  const { data: created, error } = await db.auth.admin.createUser({ email, password: randomPassword(), email_confirm: true, user_metadata: { full_name: name } });
  if (created?.user) userId = created.user.id;
  else if (error) {
    const { data: existing } = await db.from("profiles").select("id").eq("email", email).maybeSingle();
    userId = existing?.id ?? null;
  }
  if (!userId) return null;
  await db.from("profiles").update({ full_name: name, mobile: app.mobile ?? undefined }).eq("id", userId);
  await db.from("applications").update({ user_id: userId }).eq("id", app.id);
  return userId;
}

async function notifyApplicant(app: Awaited<ReturnType<typeof loadApp>>, templateKey: string, vars: Record<string, string | number | null | undefined>, link?: string) {
  await notify({
    userId: app.user_id,
    email: app.email ?? (app.applicant as { email?: string } | null)?.email,
    mobile: app.mobile ?? (app.applicant as { mobile?: string } | null)?.mobile,
    templateKey,
    vars: { name: applicantName(app.applicant), tracking_id: app.tracking_id, program: app.programs?.name ?? "", ...vars },
    link: link ?? `/apply/status/${app.tracking_id}`,
  });
}

function revalidate(id?: string) {
  revalidatePath("/admin/admissions");
  if (id) revalidatePath(`/admin/admissions/${id}`);
  revalidatePath("/admin");
}

/* ---------------- Document verification ---------------- */
const docSchema = z.object({ docId: uuid, status: z.enum(["accepted", "rejected", "reupload_requested", "pending"]), remark: z.string().max(500).optional().default("") });

export async function verifyDocument(input: z.infer<typeof docSchema>): Promise<ActionResult> {
  const parsed = docSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { user, db } = await adminCtx();
  const { docId, status, remark } = parsed.data;
  const { data: doc } = await db.from("application_documents").select("id, type, application_id").eq("id", docId).maybeSingle();
  if (!doc) return fail("Document not found");
  if ((status === "rejected" || status === "reupload_requested") && !remark.trim()) return fail("A remark is required when rejecting or requesting re-upload");
  const { error } = await db.from("application_documents").update({ verification_status: status, verifier_id: user.id, remark: remark || null }).eq("id", docId);
  if (error) return fail(error.message);
  const app = await loadApp(db, doc.application_id);
  await db.from("applications").update({ remarks: [...((app.remarks as unknown[]) ?? []), { by: user.id, at: new Date().toISOString(), text: `Document ${doc.type}: ${status}${remark ? " — " + remark : ""}`, status: app.status }] as never }).eq("id", app.id);
  await logActivity(`admin.application_document.${status}`, "application_document", docId, { application_id: app.id, type: doc.type, remark });
  if (status === "reupload_requested") await notifyApplicant(app, "reupload_requested", { document: doc.type, remark });
  revalidate(app.id);
  return ok(undefined, `Document marked ${status.replace("_", " ")}`);
}

/** Accept every pending document of an application in one step (the usual case for a clean file). */
export async function acceptAllDocuments(input: { applicationId: string }): Promise<ActionResult<{ accepted: number }>> {
  const id = uuid.safeParse(input.applicationId);
  if (!id.success) return fail("Invalid application");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, id.data);
  if (app.status !== "APPLICANT") return fail(`Documents are locked once the application is ${app.status}`);
  const { data: rows, error } = await db.from("application_documents").update({ verification_status: "accepted", verifier_id: user.id, remark: null }).eq("application_id", app.id).eq("verification_status", "pending").select("id, type");
  if (error) return fail(error.message);
  const types = (rows ?? []).map((r) => r.type);
  if (types.length) {
    await db.from("applications").update({ remarks: [...((app.remarks as unknown[]) ?? []), { by: user.id, at: new Date().toISOString(), text: `Documents accepted: ${types.join(", ")}`, status: app.status }] as never }).eq("id", app.id);
    await logActivity("admin.application_document.accept_all", "application", app.id, { types });
  }
  revalidate(app.id);
  return ok({ accepted: types.length }, types.length ? `${types.length} document(s) accepted` : "No pending documents");
}

/* ---------------- Remarks ---------------- */
const remarkSchema = z.object({ id: uuid, text: z.string().min(2).max(1000) });
export async function addRemark(input: z.infer<typeof remarkSchema>): Promise<ActionResult> {
  const parsed = remarkSchema.safeParse(input);
  if (!parsed.success) return fail("Remark too short");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, parsed.data.id);
  await db.from("applications").update({ remarks: [...((app.remarks as unknown[]) ?? []), { by: user.id, at: new Date().toISOString(), text: parsed.data.text, status: app.status }] as never }).eq("id", app.id);
  await logActivity("admin.application.remark", "application", app.id, { text: parsed.data.text });
  revalidate(app.id);
  return ok(undefined, "Remark added");
}

/* ---------------- Status transitions ---------------- */
async function doTransition(db: Db, actorId: string, app: Awaited<ReturnType<typeof loadApp>>, to: AppStatus, reason: string) {
  const { error } = await db.rpc("transition_application", { p_application_id: app.id, p_to: to, p_reason: reason, p_actor: actorId });
  if (error) throw new Error(error.message);
  await logActivity(`admin.application.${to.toLowerCase()}`, "application", app.id, { from: app.status, to, reason });
  await notifyApplicant(app, "application_status", { status: to, remark: reason });
}

const verifySchema = z.object({ id: uuid, remark: z.string().max(500).optional().default("") });
export async function verifyApplication(input: z.infer<typeof verifySchema>): Promise<ActionResult> {
  const parsed = verifySchema.safeParse(input);
  if (!parsed.success) return fail("Invalid input");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, parsed.data.id);
  if (app.status !== "APPLICANT") return fail(`Cannot verify from status ${app.status}`);
  const { data: docs } = await db.from("application_documents").select("verification_status").eq("application_id", app.id);
  const list = docs ?? [];
  if (list.length === 0 || list.some((d) => d.verification_status !== "accepted")) return fail("All documents must be accepted before verifying");
  await doTransition(db, user.id, app, "VERIFIED", parsed.data.remark || "Documents verified");
  revalidate(app.id);
  return ok(undefined, "Application verified");
}

/** Creates the first instalment invoice from the program fee structure. Returns the invoice or null when no user. */
async function createFirstInvoice(db: Db, app: Awaited<ReturnType<typeof loadApp>>) {
  const userId = await ensureApplicantUser(db, app);
  if (!userId) return null;
  const { data: existing } = await db.from("invoices").select("id, amount, due_at").eq("application_id", app.id).neq("status", "cancelled").limit(1).maybeSingle();
  if (existing) return existing;
  const fs = parseFeeStructure(app.programs?.fee_structure);
  const first = fs.instalments[0] ?? { no: 1, label: "Admission fee", amount: fs.total, due_days: 15 };
  const due_at = addDays(new Date(), first.due_days || 15).toISOString();
  const { data: inv, error } = await db.from("invoices").insert({
    student_id: userId,
    application_id: app.id,
    invoice_no: await nextInvoiceNo(db),
    description: `${app.programs?.code ?? ""} ${first.label} (instalment ${first.no})`,
    line_items: [{ head: first.label, amount: first.amount, instalment_no: first.no }] as never,
    amount: first.amount,
    due_at,
    status: "due",
  }).select("id, amount, due_at").single();
  if (error) throw new Error(error.message);
  return inv;
}

export async function shortlistApplication(input: z.infer<typeof verifySchema>): Promise<ActionResult> {
  const parsed = verifySchema.safeParse(input);
  if (!parsed.success) return fail("Invalid input");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, parsed.data.id);
  if (app.status !== "VERIFIED") return fail(app.status === "APPLICANT" ? "Verify the application (accept all documents) before shortlisting" : `Cannot shortlist from status ${app.status}`);
  await doTransition(db, user.id, app, "SHORTLISTED", parsed.data.remark || "Shortlisted");
  try {
    const inv = await createFirstInvoice(db, app);
    if (inv) {
      const fresh = await loadApp(db, app.id);
      await notifyApplicant(fresh, "fee_due", { amount: Number(inv.amount).toLocaleString("en-IN"), due: inv.due_at ? new Date(inv.due_at).toDateString() : "" }, `/apply/status/${fresh.tracking_id}`);
      await logActivity("admin.invoice.create", "invoice", inv.id, { application_id: app.id, amount: inv.amount });
    }
  } catch (e) {
    revalidate(app.id);
    return ok(undefined, `Shortlisted, but invoice failed: ${(e as Error).message}`);
  }
  revalidate(app.id);
  return ok(undefined, "Shortlisted and fee invoice raised");
}

const rejectSchema = z.object({ id: uuid, reason: z.string().min(3, "Reason required").max(500) });
export async function rejectApplication(input: z.infer<typeof rejectSchema>): Promise<ActionResult> {
  const parsed = rejectSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, parsed.data.id);
  if (["ENROLLED", "REJECTED", "WITHDRAWN"].includes(app.status)) return fail(`Cannot reject from status ${app.status}`);
  await doTransition(db, user.id, app, "REJECTED", parsed.data.reason);
  await db.from("invoices").update({ status: "cancelled" }).eq("application_id", app.id).eq("status", "due");
  revalidate(app.id);
  return ok(undefined, "Application rejected");
}

export async function withdrawApplication(input: z.infer<typeof rejectSchema>): Promise<ActionResult> {
  const parsed = rejectSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, parsed.data.id);
  if (["ENROLLED", "WITHDRAWN"].includes(app.status)) return fail(`Cannot withdraw from status ${app.status}`);
  await doTransition(db, user.id, app, "WITHDRAWN", parsed.data.reason);
  await db.from("invoices").update({ status: "cancelled" }).eq("application_id", app.id).eq("status", "due");
  revalidate(app.id);
  return ok(undefined, "Application withdrawn");
}

const feeSchema = z.object({ id: uuid, amount: z.coerce.number().positive().optional(), reference: z.string().max(120).optional().default(""), remark: z.string().max(500).optional().default("") });
/** Offline payment: records a captured payment + receipt, marks invoice paid, FEE_PAID → enrol_from_application. */
export async function markFeePaidOffline(input: z.infer<typeof feeSchema>): Promise<ActionResult<{ enrolment_id?: string }>> {
  const parsed = feeSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { user, db } = await adminCtx();
  const app = await loadApp(db, parsed.data.id);
  if (app.status !== "SHORTLISTED") return fail(`Shortlist the application before recording a fee (status is ${app.status})`);
  const userId = await ensureApplicantUser(db, app);
  if (!userId) return fail("Applicant has no email; cannot create account");
  let inv = await createFirstInvoice(db, { ...app, user_id: userId });
  if (!inv) return fail("Could not create invoice");
  const amount = parsed.data.amount ?? Number(inv.amount);
  const rno = await nextReceiptNo(db);
  const { data: pay, error: pErr } = await db.from("payments").insert({
    invoice_id: inv.id, student_id: userId, gateway: "offline", order_id: parsed.data.reference || null, payment_id: parsed.data.reference || rno, amount, status: "captured", receipt_no: rno,
    raw: { mode: "offline", recorded_by: user.id, remark: parsed.data.remark } as never,
  }).select("id").single();
  if (pErr) return fail(pErr.message);
  await db.from("invoices").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", inv.id);
  inv = { ...inv, amount };
  await logActivity("admin.payment.offline", "payment", pay.id, { application_id: app.id, invoice_id: inv.id, amount, receipt_no: rno });
  await doTransition(db, user.id, { ...app, user_id: userId }, "FEE_PAID", parsed.data.remark || `Offline payment ${rno}`);
  await notifyApplicant({ ...app, user_id: userId }, "fee_paid", { amount: amount.toLocaleString("en-IN"), receipt: rno }, "/student/fees");
  const { data: enrId, error: eErr } = await db.rpc("enrol_from_application", { p_application_id: app.id, p_actor: user.id });
  if (eErr) {
    revalidate(app.id);
    return ok({ }, `Fee recorded (receipt ${rno}) but enrolment failed: ${eErr.message}`);
  }
  const { data: enr } = await db.from("enrolments").select("id, enrolment_id, workspace_email").eq("id", enrId as string).maybeSingle();
  await logActivity("admin.enrolment.create", "enrolment", enrId as string, { application_id: app.id, enrolment_id: enr?.enrolment_id });
  await completeEnrolment(enrId as string); // workspace account, welcome with sign-in steps, mentor introduction
  revalidate(app.id);
  revalidatePath("/admin/students");
  return ok({ enrolment_id: enr?.enrolment_id }, `Fee recorded; enrolled as ${enr?.enrolment_id ?? "student"}`);
}

/* ---------------- Bulk ---------------- */
const bulkSchema = z.object({ ids: z.array(uuid).min(1).max(200), to: z.enum(["SHORTLISTED", "REJECTED"]), remark: z.string().max(500).optional().default("") });
export async function bulkTransitionApplications(input: z.infer<typeof bulkSchema>): Promise<ActionResult<{ done: number; skipped: string[] }>> {
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  if (parsed.data.to === "REJECTED" && !parsed.data.remark.trim()) return fail("A remark is required to reject");
  await adminCtx();
  let done = 0;
  const skipped: string[] = [];
  for (const id of parsed.data.ids) {
    const res = parsed.data.to === "SHORTLISTED" ? await shortlistApplication({ id, remark: parsed.data.remark }) : await rejectApplication({ id, reason: parsed.data.remark });
    if (res.ok) done++; else skipped.push(`${id.slice(0, 8)}: ${res.error}`);
  }
  await logActivity(`admin.application.bulk_${parsed.data.to.toLowerCase()}`, "application", undefined, { count: done, skipped: skipped.length });
  revalidate();
  return ok({ done, skipped }, `${done} application(s) ${parsed.data.to.toLowerCase()}${skipped.length ? `, ${skipped.length} skipped` : ""}`);
}
