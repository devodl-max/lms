"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addDays, addMonths, format } from "date-fns";
import { logActivity } from "@/lib/auth";
import { adminCtx, fail, ok, type ActionResult } from "../_components/p1-lib";
import { notify } from "../_components/p1-notify";

const uuid = z.string().uuid();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
type Db = ReturnType<typeof import("@/lib/supabase/server").createAdminClient>;

function revalidate(batchId?: string) {
  revalidatePath("/admin/batches");
  if (batchId) revalidatePath(`/admin/batches/${batchId}`);
  revalidatePath("/admin/timetable");
}

/** Creates batch_semesters for every program semester that the batch is missing (6-month blocks from the start date). */
async function ensureBatchSemesters(db: Db, batchId: string, programId: string, start: string) {
  const [{ data: sems }, { data: have }] = await Promise.all([
    db.from("semesters").select("id, number").eq("program_id", programId).order("number"),
    db.from("batch_semesters").select("semester_id").eq("batch_id", batchId),
  ]);
  const existing = new Set((have ?? []).map((h) => h.semester_id));
  const rows = (sems ?? []).filter((s) => !existing.has(s.id)).map((s) => {
    const sStart = addMonths(new Date(start), (s.number - 1) * 6);
    const sEnd = addDays(addMonths(sStart, 6), -1);
    return { batch_id: batchId, semester_id: s.id, start_date: format(sStart, "yyyy-MM-dd"), end_date: format(sEnd, "yyyy-MM-dd"), exam_window_start: format(addDays(sEnd, -14), "yyyy-MM-dd"), exam_window_end: format(sEnd, "yyyy-MM-dd") };
  });
  if (rows.length) await db.from("batch_semesters").insert(rows);
  return rows.length;
}

/* ---------------- Batch create / edit ---------------- */
const batchSchema = z.object({ id: uuid.optional(), programId: uuid, intake_label: z.string().trim().min(2).max(40), start_date: dateStr, end_date: dateStr.optional().or(z.literal("")), status: z.enum(["upcoming", "running", "completed"]) });
export async function upsertBatch(input: z.infer<typeof batchSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid batch");
  const { db } = await adminCtx();
  const d = parsed.data;
  const { data: program } = await db.from("programs").select("code, duration_semesters").eq("id", d.programId).maybeSingle();
  if (!program) return fail("Program not found");
  const end_date = d.end_date || format(addDays(addMonths(new Date(d.start_date), program.duration_semesters * 6), -1), "yyyy-MM-dd");
  const row = { program_id: d.programId, intake_label: d.intake_label, start_date: d.start_date, end_date, status: d.status };
  const { data, error } = await (d.id ? db.from("batches").update(row).eq("id", d.id).select("id").single() : db.from("batches").insert(row).select("id").single());
  if (error) return fail(error.message.includes("duplicate") ? `Batch ${d.intake_label} already exists for ${program.code}` : error.message);
  const created = await ensureBatchSemesters(db, data.id, d.programId, d.start_date);
  if (!d.id) {
    const { data: g } = await db.from("groups").select("id").eq("type", "batch").eq("batch_id", data.id).maybeSingle();
    if (!g) await db.from("groups").insert({ name: `${program.code} ${d.intake_label}`, type: "batch", batch_id: data.id });
  }
  await logActivity(`admin.batch.${d.id ? "update" : "create"}`, "batch", data.id, { ...row, semesters_created: created });
  revalidate(data.id);
  return ok({ id: data.id }, `Batch ${d.intake_label} saved${created ? ` · ${created} semester block(s) created` : ""}`);
}

export async function deleteBatch(input: { id: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { count } = await db.from("enrolments").select("id", { count: "exact", head: true }).eq("batch_id", input.id);
  if (count) return fail(`Batch has ${count} enrolment(s); mark it completed instead`);
  const { error } = await db.from("batches").delete().eq("id", input.id);
  if (error) return fail(error.message);
  await logActivity("admin.batch.delete", "batch", input.id);
  revalidate();
  return ok(undefined, "Batch deleted");
}

/* ---------------- Batch semesters (dates + exam windows) ---------------- */
export async function saveBatchSemesters(formData: FormData) {
  const { db } = await adminCtx();
  const batchId = String(formData.get("batch_id") ?? "");
  const ids = formData.getAll("bs_id").map(String);
  const starts = formData.getAll("start_date").map(String);
  const ends = formData.getAll("end_date").map(String);
  const exS = formData.getAll("exam_window_start").map(String);
  const exE = formData.getAll("exam_window_end").map(String);
  for (let i = 0; i < ids.length; i++) {
    if (!uuid.safeParse(ids[i]).success || !starts[i] || !ends[i]) continue;
    if (starts[i] > ends[i]) redirect(`/admin/batches/${batchId}?error=${encodeURIComponent("Semester start must be before end")}`);
    await db.from("batch_semesters").update({ start_date: starts[i], end_date: ends[i], exam_window_start: exS[i] || null, exam_window_end: exE[i] || null }).eq("id", ids[i]);
  }
  await logActivity("admin.batch.semesters", "batch", batchId, { count: ids.length });
  revalidate(batchId);
  redirect(`/admin/batches/${batchId}?saved=1`);
}

/* ---------------- Academic calendar ---------------- */
const eventSchema = z.object({ batchId: uuid.optional(), programId: uuid.optional(), event_type: z.enum(["holiday", "exam", "deadline", "event", "semester_start", "semester_end"]), title: z.string().trim().min(2).max(160), date: dateStr, end_date: dateStr.optional().or(z.literal("")), notify_before_days: z.coerce.number().int().min(0).max(60).default(1), scope: z.enum(["batch", "program", "global"]).default("batch") });
export async function addCalendarEvent(input: z.infer<typeof eventSchema>): Promise<ActionResult> {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid event");
  const { db } = await adminCtx();
  const d = parsed.data;
  const row = { batch_id: d.scope === "batch" ? d.batchId ?? null : null, program_id: d.scope === "program" ? d.programId ?? null : null, event_type: d.event_type, title: d.title, date: d.date, end_date: d.end_date || null, notify_before_days: d.notify_before_days };
  const { data, error } = await db.from("academic_calendar").insert(row).select("id").single();
  if (error) return fail(error.message);
  await logActivity("admin.calendar.create", "academic_calendar", data.id, row);
  if (d.event_type === "holiday" && d.scope === "batch" && d.batchId) {
    // Holiday handling: cancel already-generated sessions that fall on the holiday.
    const { data: bs } = await db.from("batch_semesters").select("id").eq("batch_id", d.batchId);
    const ids = (bs ?? []).map((b) => b.id);
    if (ids.length) {
      const from = `${d.date}T00:00:00+05:30`, to = `${d.end_date || d.date}T23:59:59+05:30`;
      const { data: cancelled } = await db.from("sessions").update({ status: "cancelled" }).in("batch_semester_id", ids).gte("starts_at", from).lte("starts_at", to).eq("status", "scheduled").select("id");
      if (cancelled?.length) await logActivity("admin.sessions.cancel_holiday", "batch", d.batchId, { count: cancelled.length, date: d.date });
      revalidate(d.batchId);
      return ok(undefined, `Holiday added${cancelled?.length ? `; ${cancelled.length} scheduled session(s) cancelled` : ""}`);
    }
  }
  revalidate(d.batchId);
  return ok(undefined, "Calendar event added");
}

export async function deleteCalendarEvent(input: { id: string; batchId?: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { error } = await db.from("academic_calendar").delete().eq("id", input.id);
  if (error) return fail(error.message);
  await logActivity("admin.calendar.delete", "academic_calendar", input.id);
  revalidate(input.batchId);
  return ok(undefined, "Event removed");
}

/* ---------------- Batch status promotion ---------------- */
export async function promoteBatchStatus(input: { id: string }): Promise<ActionResult> {
  const { user, db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { data: b } = await db.from("batches").select("id, status, intake_label, program_id").eq("id", input.id).maybeSingle();
  if (!b) return fail("Batch not found");
  const next = b.status === "upcoming" ? "running" : b.status === "running" ? "completed" : null;
  if (!next) return fail("Batch is already completed");
  await db.from("batches").update({ status: next }).eq("id", b.id);
  let activated = 0;
  if (next === "running") {
    const { data: enr } = await db.from("enrolments").select("id, student_id, enrolment_id").eq("batch_id", b.id).eq("status", "ENROLLED");
    for (const e of enr ?? []) {
      await db.rpc("transition_enrolment", { p_enrolment_id: e.id, p_to: "ACTIVE", p_reason: "Batch started", p_actor: user.id });
      await notify({ userId: e.student_id, templateKey: "application_status", vars: { name: "", tracking_id: e.enrolment_id, status: "ACTIVE", remark: `Batch ${b.intake_label} has started` }, link: "/student" });
      activated++;
    }
  }
  await logActivity("admin.batch.promote_status", "batch", b.id, { from: b.status, to: next, activated });
  revalidate(b.id);
  revalidatePath("/admin/students");
  return ok(undefined, `Batch is now ${next}${activated ? ` · ${activated} student(s) activated` : ""}`);
}

/* ---------------- Groups ---------------- */
const groupSchema = z.object({ batchId: uuid, name: z.string().trim().min(2).max(80), type: z.enum(["tutorial", "project", "mentor", "community", "breakout"]), subjectId: uuid.optional().or(z.literal("")) });
export async function createGroup(input: z.infer<typeof groupSchema>): Promise<ActionResult> {
  const parsed = groupSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid group");
  const { user, db } = await adminCtx();
  const { error, data } = await db.from("groups").insert({ batch_id: parsed.data.batchId, name: parsed.data.name, type: parsed.data.type, subject_id: parsed.data.subjectId || null, created_by: user.id }).select("id").single();
  if (error) return fail(error.message);
  await logActivity("admin.group.create", "group", data.id, { name: parsed.data.name, type: parsed.data.type });
  revalidate(parsed.data.batchId);
  return ok(undefined, "Group created");
}

export async function deleteGroup(input: { id: string; batchId: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  if (!uuid.safeParse(input.id).success) return fail("Invalid");
  const { data: g } = await db.from("groups").select("type").eq("id", input.id).maybeSingle();
  if (g?.type === "batch") return fail("The batch-wide group cannot be deleted");
  const { error } = await db.from("groups").delete().eq("id", input.id);
  if (error) return fail(error.message);
  await logActivity("admin.group.delete", "group", input.id);
  revalidate(input.batchId);
  return ok(undefined, "Group deleted");
}

const memberSchema = z.object({ groupId: uuid, batchId: uuid, studentId: uuid.optional(), all: z.boolean().optional() });
export async function addGroupMembers(input: z.infer<typeof memberSchema>): Promise<ActionResult> {
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid");
  const { db } = await adminCtx();
  let ids: string[] = [];
  if (parsed.data.all) {
    const { data } = await db.from("enrolments").select("student_id").eq("batch_id", parsed.data.batchId).in("status", ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"]);
    ids = (data ?? []).map((e) => e.student_id);
  } else if (parsed.data.studentId) ids = [parsed.data.studentId];
  if (!ids.length) return fail("No students to add");
  const { error } = await db.from("group_members").upsert(ids.map((user_id) => ({ group_id: parsed.data.groupId, user_id })), { onConflict: "group_id,user_id", ignoreDuplicates: true });
  if (error) return fail(error.message);
  await logActivity("admin.group.add_members", "group", parsed.data.groupId, { count: ids.length });
  revalidate(parsed.data.batchId);
  return ok(undefined, `${ids.length} member(s) added`);
}

export async function removeGroupMember(input: { groupId: string; userId: string; batchId: string }): Promise<ActionResult> {
  const { db } = await adminCtx();
  const { error } = await db.from("group_members").delete().eq("group_id", input.groupId).eq("user_id", input.userId);
  if (error) return fail(error.message);
  await logActivity("admin.group.remove_member", "group", input.groupId, { user_id: input.userId });
  revalidate(input.batchId);
  return ok(undefined, "Member removed");
}
