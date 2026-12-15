"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/auth";
import { sendPasswordEmail } from "@/lib/password";
import { adminCtx, fail, ok, type ActionResult } from "../_components/p1-lib";
import { notify } from "../_components/p1-notify";

const uuid = z.string().uuid();
type Db = ReturnType<typeof import("@/lib/supabase/server").createAdminClient>;

async function loadEnrolment(db: Db, id: string) {
  const { data, error } = await db.from("enrolments").select("*, profiles!enrolments_student_id_fkey(id, full_name, email, mobile, photo_url), programs(id, code, name), batches(id, intake_label, start_date, end_date)").eq("id", id).maybeSingle();
  if (error || !data) throw new Error(error?.message ?? "Enrolment not found");
  return data;
}

function revalidate(id: string) {
  revalidatePath("/admin/students");
  revalidatePath(`/admin/students/${id}`);
}

/* ---------------- Lifecycle status ---------------- */
const statusSchema = z.object({ id: uuid, to: z.enum(["ACTIVE", "SUSPENDED", "WITHDRAWN"]), reason: z.string().min(3, "Reason required").max(500) });
export async function changeEnrolmentStatus(input: z.infer<typeof statusSchema>): Promise<ActionResult> {
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { user, db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  if (enr.status === parsed.data.to) return fail(`Already ${enr.status}`);
  const { error } = await db.rpc("transition_enrolment", { p_enrolment_id: enr.id, p_to: parsed.data.to, p_reason: parsed.data.reason, p_actor: user.id });
  if (error) return fail(error.message);
  await logActivity(`admin.enrolment.${parsed.data.to.toLowerCase()}`, "enrolment", enr.id, { from: enr.status, reason: parsed.data.reason });
  await notify({ userId: enr.student_id, templateKey: "application_status", vars: { name: enr.profiles?.full_name, tracking_id: enr.enrolment_id, status: parsed.data.to, remark: parsed.data.reason }, link: "/student" });
  revalidate(enr.id);
  return ok(undefined, `Status changed to ${parsed.data.to}`);
}

/* ---------------- Promotion override ---------------- */
const promoSchema = z.object({ id: uuid, semester: z.coerce.number().int().min(1).max(12), reason: z.string().min(3).max(500) });
export async function overridePromotion(input: z.infer<typeof promoSchema>): Promise<ActionResult> {
  const parsed = promoSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { user, db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  const { data: sems } = await db.from("semesters").select("number").eq("program_id", enr.program_id);
  const max = Math.max(1, ...(sems ?? []).map((s) => s.number));
  if (parsed.data.semester > max) return fail(`Program has only ${max} semester(s)`);
  const { error } = await db.from("enrolments").update({ current_semester: parsed.data.semester }).eq("id", enr.id);
  if (error) return fail(error.message);
  await db.rpc("transition_enrolment", { p_enrolment_id: enr.id, p_to: "PROMOTED", p_reason: `Promotion override to semester ${parsed.data.semester}: ${parsed.data.reason}`, p_actor: user.id });
  // Note the override on the latest semester result (if any) for audit.
  const { data: sr } = await db.from("semester_results").select("id").eq("enrolment_id", enr.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (sr) await db.from("semester_results").update({ override_reason: parsed.data.reason, outcome: "promoted" }).eq("id", sr.id);
  await logActivity("admin.enrolment.promotion_override", "enrolment", enr.id, { from_semester: enr.current_semester, to_semester: parsed.data.semester, reason: parsed.data.reason });
  await notify({ userId: enr.student_id, templateKey: "application_status", vars: { name: enr.profiles?.full_name, tracking_id: enr.enrolment_id, status: `PROMOTED to semester ${parsed.data.semester}`, remark: parsed.data.reason }, link: "/student" });
  revalidate(enr.id);
  return ok(undefined, `Promoted to semester ${parsed.data.semester}`);
}

/* ---------------- Mentor reassignment ---------------- */
const mentorSchema = z.object({ id: uuid, mentorId: uuid });
export async function reassignMentor(input: z.infer<typeof mentorSchema>): Promise<ActionResult> {
  const parsed = mentorSchema.safeParse(input);
  if (!parsed.success) return fail("Pick a mentor");
  const { db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  const { data: mentor } = await db.from("profiles").select("id, full_name, email, roles").eq("id", parsed.data.mentorId).maybeSingle();
  if (!mentor || !mentor.roles.includes("mentor")) return fail("Selected user is not a mentor");
  const { data: load } = await db.rpc("mentor_load", { p_mentor_id: mentor.id });
  const { data: capRow } = await db.from("platform_settings").select("value").eq("key", "mentor_cap").maybeSingle();
  const cap = Number(capRow?.value ?? 250) || 250;
  await db.from("mentor_assignments").update({ active: false }).eq("student_id", enr.student_id).eq("active", true);
  const { error } = await db.from("mentor_assignments").upsert({ mentor_id: mentor.id, student_id: enr.student_id, batch_id: enr.batch_id, active: true }, { onConflict: "mentor_id,student_id" });
  if (error) return fail(error.message);
  await logActivity("admin.mentor.reassign", "enrolment", enr.id, { mentor_id: mentor.id, load: load ?? 0 });
  await notify({ userId: enr.student_id, templateKey: "mentor_assigned", vars: { name: enr.profiles?.full_name, mentor: mentor.full_name, contact: mentor.email ?? "" }, link: "/student/mentor" });
  revalidate(enr.id);
  const warn = (load ?? 0) + 1 >= cap ? ` — warning: ${mentor.full_name} now has ${(load ?? 0) + 1} learners (cap ${cap})` : "";
  return ok(undefined, `Mentor set to ${mentor.full_name}${warn}`);
}

/* ---------------- ID card ---------------- */
const idSchema = z.object({ id: uuid });
export async function regenerateIdCard(input: z.infer<typeof idSchema>): Promise<ActionResult<{ path: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid");
  const { user, db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  let bytes: Uint8Array | null = null;
  try {
    const { pdf } = await import("@/lib/pdf-branded");
    const validTill = enr.batches?.end_date ?? new Date(Date.now() + 2 * 365 * 86400000).toISOString().slice(0, 10);
    bytes = await pdf.idCard({ studentName: enr.profiles?.full_name ?? "", enrolmentId: enr.enrolment_id, program: enr.programs?.name ?? "", batch: enr.batches?.intake_label ?? "", validTill, photoUrl: enr.profiles?.photo_url ?? undefined, mobile: enr.profiles?.mobile ?? "", email: enr.profiles?.email ?? undefined });
  } catch (e) {
    console.warn("[id-card] @ssu/pdf failed, using minimal fallback:", (e as Error).message);
  }
  if (!bytes) {
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    const page = doc.addPage([243, 153]); // CR80 card @ 72dpi
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const reg = await doc.embedFont(StandardFonts.Helvetica);
    page.drawRectangle({ x: 0, y: 123, width: 243, height: 30, color: rgb(0.604, 0.231, 0.18) });
    page.drawText("SRI SRI UNIVERSITY · ONLINE LEARNING", { x: 10, y: 134, size: 8, font, color: rgb(1, 1, 1) });
    page.drawText(enr.profiles?.full_name ?? "", { x: 10, y: 100, size: 11, font });
    page.drawText(enr.enrolment_id, { x: 10, y: 84, size: 9, font: reg });
    page.drawText(`${enr.programs?.name ?? ""} · ${enr.batches?.intake_label ?? ""}`, { x: 10, y: 70, size: 8, font: reg });
    page.drawText(`Semester ${enr.current_semester} · ${enr.status}`, { x: 10, y: 56, size: 8, font: reg });
    page.drawText(`Issued ${new Date().toDateString()}`, { x: 10, y: 14, size: 6, font: reg, color: rgb(0.4, 0.4, 0.4) });
    page.drawRectangle({ x: 0, y: 0, width: 243, height: 4, color: rgb(0.851, 0.604, 0.243) });
    bytes = await doc.save();
  }
  const path = `id-cards/${enr.student_id}/${enr.enrolment_id.replace(/\//g, "-")}.pdf`;
  const { error } = await db.storage.from("certificates").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (error) return fail(`Upload failed: ${error.message}`);
  await db.from("enrolments").update({ id_card_ref: path }).eq("id", enr.id);
  await db.from("certificates").insert({ enrolment_id: enr.id, type: "id_card", pdf_ref: path, issued_by: user.id, meta: { regenerated: true } as never });
  await logActivity("admin.enrolment.id_card", "enrolment", enr.id, { path });
  revalidate(enr.id);
  return ok({ path }, "ID card regenerated");
}

/* ---------------- Workspace email ---------------- */
export async function provisionWorkspace(input: z.infer<typeof idSchema>): Promise<ActionResult<{ email: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid");
  const { db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  const [first = "student", ...rest] = (enr.profiles?.full_name ?? "student").trim().split(/\s+/);
  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN ?? "srisriuniversity.edu.in";
  let email = `${enr.enrolment_id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@${domain}`;
  let created = true;
  try {
    const { adapters } = await import("@ssu/adapters");
    const r = await adapters.workspace.provisionUser({ firstName: first, lastName: rest.join(" "), enrolmentId: enr.enrolment_id, personalEmail: enr.profiles?.email ?? "" });
    email = r.email; created = r.created;
  } catch (e) {
    return fail(`Workspace adapter failed: ${(e as Error).message}`);
  }
  await db.from("enrolments").update({ workspace_email: email }).eq("id", enr.id);
  await logActivity("admin.enrolment.workspace_provision", "enrolment", enr.id, { email, created });
  await notify({ userId: enr.student_id, templateKey: "welcome", vars: { name: enr.profiles?.full_name, enrolment_id: enr.enrolment_id, email }, link: "/student" });
  revalidate(enr.id);
  return ok({ email }, `${created ? "Provisioned" : "Linked existing"} ${email}`);
}

/* ---------------- Password reset link ---------------- */
export async function resetPasswordLink(input: z.infer<typeof idSchema>): Promise<ActionResult<{ link: string }>> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid");
  const { db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  const email = enr.profiles?.email;
  if (!email) return fail("Student has no email");
  const link = await sendPasswordEmail(email, "admin", enr.profiles?.full_name);
  if (!link) return fail("No sign-in account exists for this email");
  await logActivity("admin.user.reset_password_link", "profile", enr.student_id, { enrolment_id: enr.enrolment_id });
  return ok({ link }, "Password reset link generated and emailed to the student");
}

/* ---------------- Chapter unlock ---------------- */
const unlockSchema = z.object({ id: uuid, chapterId: uuid, reason: z.string().max(300).optional().default("") });
export async function unlockChapter(input: z.infer<typeof unlockSchema>): Promise<ActionResult> {
  const parsed = unlockSchema.safeParse(input);
  if (!parsed.success) return fail("Pick a chapter");
  const { user, db } = await adminCtx();
  const enr = await loadEnrolment(db, parsed.data.id);
  const { error } = await db.from("chapter_unlocks").upsert({ student_id: enr.student_id, chapter_id: parsed.data.chapterId, unlocked_by: user.id, reason: parsed.data.reason || "Admin unlock" });
  if (error) return fail(error.message);
  await logActivity("admin.enrolment.unlock_chapter", "chapter", parsed.data.chapterId, { student_id: enr.student_id, reason: parsed.data.reason });
  revalidate(enr.id);
  return ok(undefined, "Chapter unlocked for the student");
}
