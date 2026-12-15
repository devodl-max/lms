"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/auth";
import { adminCtx, fail, ok, type ActionResult } from "../_components/p1-lib";

const uuid = z.string().uuid();
type Db = ReturnType<typeof import("@/lib/supabase/server").createAdminClient>;

function revalidate(programId?: string) {
  revalidatePath("/admin/programs");
  if (programId) revalidatePath(`/admin/programs/${programId}`);
}
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string, d = 0) => { const n = Number(fd.get(k)); return Number.isFinite(n) ? n : d; };

/** Make sure semesters 1..n exist for the program (never deletes extra ones). */
async function ensureSemesters(db: Db, programId: string, n: number) {
  const { data } = await db.from("semesters").select("number").eq("program_id", programId);
  const have = new Set((data ?? []).map((s) => s.number));
  const missing = Array.from({ length: n }, (_, i) => i + 1).filter((x) => !have.has(x)).map((number) => ({ program_id: programId, number, credits_required: 0 }));
  if (missing.length) await db.from("semesters").insert(missing);
}

/* ---------------- Details ---------------- */
const detailsSchema = z.object({
  code: z.string().trim().min(2).max(12).regex(/^[A-Z0-9_-]+$/i, "Code: letters, digits, - or _"),
  name: z.string().trim().min(3).max(120),
  level: z.enum(["UG", "PG", "Diploma", "Certificate"]),
  duration_semesters: z.coerce.number().int().min(1).max(12),
  total_credits: z.coerce.number().int().min(0).max(400),
  description: z.string().max(2000).optional().default(""),
  image_url: z.string().max(500).optional().default(""),
  active: z.boolean(),
});

export async function createProgram(formData: FormData) {
  const { user, db } = await adminCtx();
  const parsed = detailsSchema.safeParse({ code: str(formData, "code").toUpperCase(), name: str(formData, "name"), level: str(formData, "level") || "PG", duration_semesters: num(formData, "duration_semesters", 4), total_credits: num(formData, "total_credits"), description: str(formData, "description"), image_url: str(formData, "image_url"), active: formData.get("active") === "on" });
  if (!parsed.success) redirect(`/admin/programs/new?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Invalid")}`);
  const { data, error } = await db.from("programs").insert({ ...parsed.data, description: parsed.data.description || null, image_url: parsed.data.image_url || null }).select("id").single();
  if (error) redirect(`/admin/programs/new?error=${encodeURIComponent(error.message)}`);
  await ensureSemesters(db, data.id, parsed.data.duration_semesters);
  await logActivity("admin.program.create", "program", data.id, { code: parsed.data.code, by: user.id });
  revalidate(data.id);
  redirect(`/admin/programs/${data.id}?tab=semesters`);
}

export async function updateProgramDetails(formData: FormData) {
  const { db } = await adminCtx();
  const id = str(formData, "id");
  const parsed = detailsSchema.safeParse({ code: str(formData, "code").toUpperCase(), name: str(formData, "name"), level: str(formData, "level") || "PG", duration_semesters: num(formData, "duration_semesters", 4), total_credits: num(formData, "total_credits"), description: str(formData, "description"), image_url: str(formData, "image_url"), active: formData.get("active") === "on" });
  if (!uuid.safeParse(id).success || !parsed.success) redirect(`/admin/programs/${id}?tab=details&error=${encodeURIComponent(parsed.success ? "Invalid id" : parsed.error.issues[0]?.message ?? "Invalid")}`);
  const { error } = await db.from("programs").update({ ...parsed.data, description: parsed.data.description || null, image_url: parsed.data.image_url || null }).eq("id", id);
  if (error) redirect(`/admin/programs/${id}?tab=details&error=${encodeURIComponent(error.message)}`);
  await ensureSemesters(db, id, parsed.data.duration_semesters);
  await logActivity("admin.program.update", "program", id, { fields: Object.keys(parsed.data) });
  revalidate(id);
  redirect(`/admin/programs/${id}?tab=details&saved=1`);
}

/* ---------------- Semesters ---------------- */
export async function saveSemesters(formData: FormData) {
  const { db } = await adminCtx();
  const id = str(formData, "id");
  const numbers = formData.getAll("number").map(Number);
  const credits = formData.getAll("credits_required").map(Number);
  const rows = numbers.map((number, i) => ({ program_id: id, number, credits_required: Math.max(0, credits[i] || 0) })).filter((r) => Number.isInteger(r.number) && r.number > 0);
  if (rows.length) await db.from("semesters").upsert(rows, { onConflict: "program_id,number" });
  await db.from("programs").update({ total_credits: rows.reduce((s, r) => s + r.credits_required, 0) }).eq("id", id);
  await logActivity("admin.program.semesters", "program", id, { count: rows.length });
  revalidate(id);
  redirect(`/admin/programs/${id}?tab=semesters&saved=1`);
}

/* ---------------- Fee structure ---------------- */
const feeSchema = z.object({
  programId: uuid,
  currency: z.string().trim().min(3).max(3).default("INR"),
  instalments: z.array(z.object({ no: z.number().int().min(1), label: z.string().trim().min(1).max(80), amount: z.number().min(0), due_days: z.number().int().min(0).max(3650), semester: z.number().int().min(1).optional() })).max(24),
});
export async function saveFeeStructure(input: z.infer<typeof feeSchema>): Promise<ActionResult> {
  const parsed = feeSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid fee structure");
  const { db } = await adminCtx();
  const { programId, currency, instalments } = parsed.data;
  const total = instalments.reduce((s, i) => s + i.amount, 0);
  const { error } = await db.from("programs").update({ fee_structure: { currency, total, instalments } as never }).eq("id", programId);
  if (error) return fail(error.message);
  await db.from("fee_heads").delete().eq("program_id", programId);
  if (instalments.length) await db.from("fee_heads").insert(instalments.map((i) => ({ program_id: programId, name: i.label, amount: i.amount, instalment_no: i.no, due_days: i.due_days, semester: i.semester ?? null })));
  await logActivity("admin.program.fee_structure", "program", programId, { total, instalments: instalments.length });
  revalidate(programId);
  return ok(undefined, `Fee structure saved (total ${currency} ${total.toLocaleString("en-IN")})`);
}

/* ---------------- Eligibility ---------------- */
export async function saveEligibility(formData: FormData) {
  const { db } = await adminCtx();
  const id = str(formData, "id");
  const criteria = {
    required_level: str(formData, "required_level"),
    min_percent: num(formData, "min_percent"),
    allowed_boards: str(formData, "allowed_boards").split(",").map((s) => s.trim()).filter(Boolean),
    min_age: num(formData, "min_age") || undefined,
    notes: str(formData, "notes"),
  };
  await db.from("programs").update({ eligibility_criteria: criteria as never }).eq("id", id);
  await logActivity("admin.program.eligibility", "program", id, criteria);
  revalidate(id);
  redirect(`/admin/programs/${id}?tab=eligibility&saved=1`);
}

/* ---------------- Grading ---------------- */
const gradingSchema = z.object({ programId: uuid, pass_percent: z.number().min(0).max(100), scheme: z.array(z.object({ min: z.number().min(0).max(100), grade: z.string().trim().min(1).max(4), points: z.number().min(0).max(10) })).min(2).max(15) });
export async function saveGrading(input: z.infer<typeof gradingSchema>): Promise<ActionResult> {
  const parsed = gradingSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid grading scheme");
  const { db } = await adminCtx();
  const scheme = [...parsed.data.scheme].sort((a, b) => b.min - a.min);
  const { error } = await db.from("programs").update({ grading_scheme: scheme as never, pass_percent: parsed.data.pass_percent }).eq("id", parsed.data.programId);
  if (error) return fail(error.message);
  await logActivity("admin.program.grading", "program", parsed.data.programId, { bands: scheme.length, pass_percent: parsed.data.pass_percent });
  revalidate(parsed.data.programId);
  return ok(undefined, "Grading scheme saved");
}

/* ---------------- Internal weightage ---------------- */
export async function saveWeightage(formData: FormData) {
  const { db } = await adminCtx();
  const id = str(formData, "id");
  const w = { quiz: num(formData, "quiz"), assignment: num(formData, "assignment"), forum: num(formData, "forum"), attendance: num(formData, "attendance"), internal_share: num(formData, "internal_share"), external_share: num(formData, "external_share") };
  const sumInternal = w.quiz + w.assignment + w.forum + w.attendance;
  if (sumInternal !== 100 || w.internal_share + w.external_share !== 100) redirect(`/admin/programs/${id}?tab=weightage&error=${encodeURIComponent("Internal components must total 100 and internal+external must total 100")}`);
  await db.from("programs").update({ internal_weightage: w as never }).eq("id", id);
  await logActivity("admin.program.weightage", "program", id, w);
  revalidate(id);
  redirect(`/admin/programs/${id}?tab=weightage&saved=1`);
}

/* ---------------- Promotion & degree rules ---------------- */
export async function saveRules(formData: FormData) {
  const { db } = await adminCtx();
  const id = str(formData, "id");
  const promotion_rules = { min_credit_percent: num(formData, "min_credit_percent", 50), max_backlogs: num(formData, "max_backlogs", 2), no_fee_dues: formData.get("no_fee_dues") === "on" };
  const degree_rules = { all_semesters_passed: formData.get("all_semesters_passed") === "on", project_required: formData.get("project_required") === "on", no_dues: formData.get("no_dues") === "on", min_duration_semesters: num(formData, "min_duration_semesters", 4) };
  await db.from("programs").update({ promotion_rules: promotion_rules as never, degree_rules: degree_rules as never }).eq("id", id);
  await logActivity("admin.program.rules", "program", id, { promotion_rules, degree_rules });
  revalidate(id);
  redirect(`/admin/programs/${id}?tab=rules&saved=1`);
}

/* ---------------- Certificate template ---------------- */
export async function saveCertificateTemplate(formData: FormData) {
  const { db } = await adminCtx();
  const id = str(formData, "id");
  const tpl = { registrar_name: str(formData, "registrar_name"), vice_chancellor: str(formData, "vice_chancellor"), signatory_titles: str(formData, "signatory_titles").split(",").map((s) => s.trim()).filter(Boolean), seal_text: str(formData, "seal_text"), degree_title: str(formData, "degree_title"), footer_note: str(formData, "footer_note") };
  await db.from("programs").update({ certificate_template: tpl as never }).eq("id", id);
  await logActivity("admin.program.certificate_template", "program", id, tpl);
  revalidate(id);
  redirect(`/admin/programs/${id}?tab=certificate&saved=1`);
}

/* ---------------- Curriculum: subjects / modules / chapters ---------------- */
const subjectSchema = z.object({ id: uuid.optional(), programId: uuid, semesterId: uuid, code: z.string().trim().min(2).max(20), name: z.string().trim().min(2).max(160), credits: z.coerce.number().int().min(0).max(30), type: z.enum(["core", "elective", "project"]), description: z.string().max(1000).optional() });
export async function upsertSubject(input: z.infer<typeof subjectSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = subjectSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid subject");
  const { db } = await adminCtx();
  const d = parsed.data;
  const row = { program_id: d.programId, semester_id: d.semesterId, code: d.code.toUpperCase(), name: d.name, credits: d.credits, type: d.type, description: d.description || null };
  const q = d.id ? db.from("subjects").update(row).eq("id", d.id).select("id").single() : db.from("subjects").insert(row).select("id").single();
  const { data, error } = await q;
  if (error) return fail(error.message.includes("duplicate") ? `Subject code ${row.code} already exists in this program` : error.message);
  await logActivity(`admin.subject.${d.id ? "update" : "create"}`, "subject", data.id, { code: row.code });
  revalidate(d.programId);
  return ok({ id: data.id }, `Subject ${row.code} saved`);
}

export async function deleteSubject(input: { id: string; programId: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { error } = await db.from("subjects").delete().eq("id", input.id);
  if (error) return fail(error.message);
  await logActivity("admin.subject.delete", "subject", input.id);
  revalidate(input.programId);
  return ok(undefined, "Subject deleted");
}

const moduleSchema = z.object({ id: uuid.optional(), programId: uuid, subjectId: uuid, title: z.string().trim().min(2).max(160), description: z.string().max(1000).optional(), order: z.coerce.number().int().min(1).optional() });
export async function upsertModule(input: z.infer<typeof moduleSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = moduleSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid module");
  const { db } = await adminCtx();
  const d = parsed.data;
  let order = d.order;
  if (!order && !d.id) {
    const { count } = await db.from("modules").select("id", { count: "exact", head: true }).eq("subject_id", d.subjectId);
    order = (count ?? 0) + 1;
  }
  const row = { subject_id: d.subjectId, title: d.title, description: d.description || null, ...(order ? { order } : {}) };
  const { data, error } = await (d.id ? db.from("modules").update(row).eq("id", d.id).select("id").single() : db.from("modules").insert(row).select("id").single());
  if (error) return fail(error.message);
  await logActivity(`admin.module.${d.id ? "update" : "create"}`, "module", data.id, { title: d.title });
  revalidate(d.programId);
  return ok({ id: data.id }, "Module saved");
}

export async function deleteModule(input: { id: string; programId: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { error } = await db.from("modules").delete().eq("id", input.id);
  if (error) return fail(error.message);
  await logActivity("admin.module.delete", "module", input.id);
  revalidate(input.programId);
  return ok(undefined, "Module deleted");
}

const chapterSchema = z.object({ id: uuid.optional(), programId: uuid, moduleId: uuid, title: z.string().trim().min(2).max(160), order: z.coerce.number().int().min(1).optional(), estimated_hours: z.coerce.number().min(0).max(100).optional(), prerequisite_chapter_id: uuid.nullable().optional(), unlock_type: z.enum(["prev_quiz_passed", "prev_completed", "none"]).optional() });
export async function upsertChapter(input: z.infer<typeof chapterSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = chapterSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid chapter");
  const { db } = await adminCtx();
  const d = parsed.data;
  let order = d.order;
  let prereq = d.prerequisite_chapter_id;
  if (!d.id) {
    const { data: siblings } = await db.from("chapters").select("id, order").eq("module_id", d.moduleId).order("order", { ascending: false }).limit(1);
    order = order ?? ((siblings?.[0]?.order ?? 0) + 1);
    if (prereq === undefined) prereq = siblings?.[0]?.id ?? null; // auto-chain by default
  }
  const row = { module_id: d.moduleId, title: d.title, ...(order ? { order } : {}), ...(d.estimated_hours !== undefined ? { estimated_hours: d.estimated_hours } : {}), ...(prereq !== undefined ? { prerequisite_chapter_id: prereq } : {}), ...(d.unlock_type ? { unlock_rule: { type: d.unlock_type } as never } : {}) };
  const { data, error } = await (d.id ? db.from("chapters").update(row).eq("id", d.id).select("id").single() : db.from("chapters").insert(row).select("id").single());
  if (error) return fail(error.message);
  await logActivity(`admin.chapter.${d.id ? "update" : "create"}`, "chapter", data.id, { title: d.title });
  revalidate(d.programId);
  return ok({ id: data.id }, "Chapter saved");
}

export async function deleteChapter(input: { id: string; programId: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { error } = await db.from("chapters").delete().eq("id", input.id);
  if (error) return fail(error.message);
  await logActivity("admin.chapter.delete", "chapter", input.id);
  revalidate(input.programId);
  return ok(undefined, "Chapter deleted");
}

/** Toggle the prerequisite chain for a module: on = each chapter requires the previous one; off = no prerequisites. */
export async function setPrerequisiteChain(input: { moduleId: string; programId: string; enabled: boolean }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.moduleId).success) return fail("Invalid");
  const { data: chapters } = await db.from("chapters").select("id").eq("module_id", input.moduleId).order("order");
  const list = chapters ?? [];
  for (let i = 0; i < list.length; i++) {
    await db.from("chapters").update({ prerequisite_chapter_id: input.enabled && i > 0 ? list[i - 1].id : null }).eq("id", list[i].id);
  }
  await logActivity("admin.module.prerequisite_chain", "module", input.moduleId, { enabled: input.enabled, chapters: list.length });
  revalidate(input.programId);
  return ok(undefined, input.enabled ? "Chapters chained in order" : "Prerequisites cleared");
}

/* ---------------- Clone curriculum ---------------- */
export async function cloneCurriculumAction(input: { fromProgramId: string; toProgramId: string }): Promise<ActionResult<{ chapters: number }>> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.fromProgramId).success || !uuid.safeParse(input.toProgramId).success) return fail("Pick a source program");
  if (input.fromProgramId === input.toProgramId) return fail("Source and target are the same program");
  const { data, error } = await db.rpc("clone_curriculum", { p_from_program: input.fromProgramId, p_to_program: input.toProgramId });
  if (error) return fail(error.message);
  await logActivity("admin.program.clone_curriculum", "program", input.toProgramId, { from: input.fromProgramId, chapters: data });
  revalidate(input.toProgramId);
  return ok({ chapters: data ?? 0 }, `Curriculum cloned (${data ?? 0} chapters)`);
}

/* ---------------- Faculty per subject per batch ---------------- */
const sfSchema = z.object({ programId: uuid, subjectId: uuid, batchId: uuid, facultyId: uuid.nullable() });
export async function setSubjectFaculty(input: z.infer<typeof sfSchema>): Promise<ActionResult> {
  const parsed = sfSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid");
  const { db } = await adminCtx();
  const { subjectId, batchId, facultyId, programId } = parsed.data;
  await db.from("subject_faculty").delete().eq("subject_id", subjectId).eq("batch_id", batchId);
  if (facultyId) {
    const { error } = await db.from("subject_faculty").insert({ subject_id: subjectId, batch_id: batchId, faculty_id: facultyId });
    if (error) return fail(error.message);
  }
  await logActivity("admin.subject_faculty.set", "subject", subjectId, { batch_id: batchId, faculty_id: facultyId });
  revalidate(programId);
  return ok(undefined, facultyId ? "Faculty assigned" : "Faculty cleared");
}
