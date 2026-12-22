"use server";
import { z } from "zod";
import { istLocalToIso } from "@/lib/timetable";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, hallTicketPdf, notifyUsers, ok, uploadPdf, type ActionResult } from "../_components/p2-lib";
import { fmtDateTime } from "@/lib/utils";

const uuid = z.string().uuid();

/* ---------------- Schedules ---------------- */
const scheduleSchema = z.object({
  bs: uuid,
  name: z.string().min(2).max(120),
  type: z.enum(["term_end", "backlog", "supplementary"]),
  registration_open: z.string().optional(),
  registration_close: z.string().optional(),
});

export async function createSchedule(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = scheduleSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;
  const { data, error } = await admin.from("exam_schedules").insert({
    batch_semester_id: d.bs, name: d.name, type: d.type,
    registration_open: d.registration_open ? istLocalToIso(d.registration_open) : null,
    registration_close: d.registration_close ? istLocalToIso(d.registration_close) : null,
  }).select("id").single();
  if (error) return fail(error.message);
  await audit("admin.exam_schedule.create", "exam_schedule", data.id, { name: d.name, type: d.type });
  revalidatePath("/admin/exams");
  return ok("Exam schedule created", { id: data.id });
}

export async function deleteSchedule(id: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  if (!uuid.safeParse(id).success) return fail("Invalid id");
  const { count } = await admin.from("exam_attempts").select("id", { count: "exact", head: true }).in("exam_id", (await admin.from("exams").select("id").eq("exam_schedule_id", id)).data?.map((e) => e.id) ?? ["00000000-0000-0000-0000-000000000000"]);
  if ((count ?? 0) > 0) return fail("Cannot delete: students have already attempted exams in this schedule");
  const { error } = await admin.from("exam_schedules").delete().eq("id", id);
  if (error) return fail(error.message);
  await audit("admin.exam_schedule.delete", "exam_schedule", id);
  revalidatePath("/admin/exams");
  return ok("Schedule deleted");
}

/* ---------------- Exams ---------------- */
const examSchema = z.object({
  subject_id: uuid,
  starts_at: z.string().min(10),
  duration_minutes: z.coerce.number().int().min(10).max(600),
  max_marks: z.coerce.number().min(1),
  pass_marks: z.coerce.number().min(0),
  grace_minutes: z.coerce.number().int().min(0).max(120),
  tab_switch_limit: z.coerce.number().int().min(0).max(50),
});

export async function upsertExam(scheduleId: string, examId: string | null, fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const obj = formObject(fd);
  const parsed = examSchema.safeParse(obj);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;
  if (d.pass_marks > d.max_marks) return fail("Pass marks cannot exceed max marks");
  const paperIds = fd.getAll("paper_ids").filter((v): v is string => typeof v === "string" && uuid.safeParse(v).success);
  if (paperIds.length) {
    const { count } = await admin.from("papers").select("id", { count: "exact", head: true }).in("id", paperIds).eq("subject_id", d.subject_id).eq("locked", true).eq("approved", true);
    if (count !== paperIds.length) return fail("Only question papers approved by the super admin can be used in an exam");
  }
  const starts = new Date(istLocalToIso(d.starts_at)); // admin enters IST
  if (Number.isNaN(starts.getTime())) return fail("Invalid start time");
  const ends = new Date(starts.getTime() + d.duration_minutes * 60000);
  const proctoring_config = {
    ai_monitoring: obj.ai_monitoring === "on",
    eye_tracking: obj.eye_tracking === "on",
    face_match: obj.face_match === "on",
    audio: obj.audio === "on",
    tab_switch_limit: d.tab_switch_limit,
  };
  const row = {
    exam_schedule_id: scheduleId, subject_id: d.subject_id, starts_at: starts.toISOString(), ends_at: ends.toISOString(), duration_minutes: d.duration_minutes,
    paper_id: paperIds[0] ?? null, paper_ids: paperIds, proctoring_config, max_marks: d.max_marks, pass_marks: d.pass_marks, grace_minutes: d.grace_minutes,
  };
  if (examId) {
    const { error } = await admin.from("exams").update(row).eq("id", examId);
    if (error) return fail(error.message);
    await audit("admin.exam.update", "exam", examId, { subject_id: d.subject_id, sets: paperIds.length });
  } else {
    const { data, error } = await admin.from("exams").insert(row).select("id").single();
    if (error) return fail(error.message);
    examId = data.id;
    await audit("admin.exam.create", "exam", data.id, { subject_id: d.subject_id, sets: paperIds.length });
  }
  revalidatePath(`/admin/exams/${scheduleId}`);
  return ok(examId ? "Exam saved" : "Exam created");
}

export async function deleteExam(scheduleId: string, examId: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { count } = await admin.from("exam_attempts").select("id", { count: "exact", head: true }).eq("exam_id", examId);
  if ((count ?? 0) > 0) return fail("Cannot delete: attempts exist for this exam");
  const { error } = await admin.from("exams").delete().eq("id", examId);
  if (error) return fail(error.message);
  await audit("admin.exam.delete", "exam", examId);
  revalidatePath(`/admin/exams/${scheduleId}`);
  return ok("Exam deleted");
}

/** Admin switch: an exam opens to learners only while enabled (in addition to its time window). */
export async function setExamEnabled(scheduleId: string, examId: string, enabled: boolean): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { error } = await admin.from("exams").update({ enabled, enabled_at: enabled ? new Date().toISOString() : null, enabled_by: enabled ? user.id : null }).eq("id", examId);
  if (error) return fail(error.message);
  await audit(enabled ? "admin.exam.enable" : "admin.exam.disable", "exam", examId);
  revalidatePath(`/admin/exams/${scheduleId}`);
  revalidatePath("/student/exams");
  return ok(enabled ? "Exam enabled: registered learners can now enter at the scheduled time" : "Exam disabled: learners cannot enter");
}

/* ---------------- Hall tickets ---------------- */
export async function regenerateHallTickets(scheduleId: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: schedule } = await admin.from("exam_schedules").select("id, name, batch_semesters(batch_id, batches(program_id, programs(code, name)))").eq("id", scheduleId).single();
  if (!schedule) return fail("Schedule not found");
  const bsRel = schedule.batch_semesters as unknown as { batch_id: string; batches: { program_id: string; programs: { code: string; name: string } } } | null;
  const { data: exams } = await admin.from("exams").select("id, starts_at, duration_minutes, subjects(name, code)").eq("exam_schedule_id", scheduleId);
  const examIds = (exams ?? []).map((e) => e.id);
  if (!examIds.length) return fail("No exams in this schedule yet");
  const { data: regs } = await admin.from("exam_registrations").select("id, exam_id, student_id").in("exam_id", examIds).order("created_at");
  if (!regs?.length) return fail("No registrations to regenerate");
  const studentIds = Array.from(new Set(regs.map((r) => r.student_id)));
  const { data: enrols } = await admin.from("enrolments").select("id, student_id, enrolment_id").in("student_id", studentIds).eq("batch_id", bsRel?.batch_id ?? "");
  const { data: profiles } = await admin.from("profiles").select("id, full_name").in("id", studentIds);
  const enrolBy = new Map((enrols ?? []).map((e) => [e.student_id, e]));
  const nameBy = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
  const yy = new Date().getFullYear().toString().slice(-2);
  const short = scheduleId.replace(/-/g, "").slice(0, 6).toUpperCase();
  let n = 0, pdfs = 0;
  for (const [i, r] of regs.entries()) {
    const exam = exams!.find((e) => e.id === r.exam_id)!;
    const subj = exam.subjects as unknown as { name: string; code: string } | null;
    const hall = `HT/${yy}/${short}/${String(i + 1).padStart(4, "0")}`;
    const enr = enrolBy.get(r.student_id);
    let ref: string | null = null;
    try {
      const bytes = await hallTicketPdf({
        hallTicketNo: hall, studentName: nameBy.get(r.student_id) ?? "Student", enrolmentId: enr?.enrolment_id ?? "-", program: bsRel?.batches?.programs?.name ?? "", batch: schedule.name,
        exams: [{ subject: subj?.name ?? "", code: subj?.code, date: fmtDateTime(exam.starts_at).split(",")[0] ?? "", time: fmtDateTime(exam.starts_at).split(",")[1]?.trim() ?? "", duration: `${exam.duration_minutes} min`, mode: "Online proctored" }],
        instructions: ["Log in 15 minutes early and complete the identity check (photo + ID + face match).", "Keep your Aadhaar-verified ID at hand.", "Tab switching beyond the configured limit auto-flags the attempt.", "This hall ticket is valid only with a photo ID."],
        qrToken: hall,
      });
      ref = await uploadPdf(admin, "certificates", `${enr?.id ?? r.student_id}/hall-ticket-${exam.id}.pdf`, bytes);
      pdfs++;
    } catch { /* keep number even if PDF fails */ }
    await admin.from("exam_registrations").update({ hall_ticket_no: hall, hall_ticket_pdf_ref: ref ?? undefined }).eq("id", r.id);
    n++;
  }
  await notifyUsers(admin, studentIds, "exam_registered", { exam: schedule.name, hall_ticket: "regenerated" }, { link: "/student/exams" });
  await audit("admin.exam.hall_tickets.regenerate", "exam_schedule", scheduleId, { registrations: n, pdfs });
  revalidatePath(`/admin/exams/${scheduleId}`);
  return ok(`Regenerated ${n} hall tickets (${pdfs} PDFs)`);
}

/* ---------------- Evaluator assignment ---------------- */
export async function assignEvaluators(scheduleId: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: exams } = await admin.from("exams").select("id").eq("exam_schedule_id", scheduleId);
  const examIds = (exams ?? []).map((e) => e.id);
  if (!examIds.length) return fail("No exams in schedule");
  const { data: attempts } = await admin.from("exam_attempts").select("id").in("exam_id", examIds).in("status", ["submitted", "auto_submitted"]);
  const attemptIds = (attempts ?? []).map((a) => a.id);
  if (!attemptIds.length) return fail("No submitted attempts to assign");
  const { data: existing } = await admin.from("evaluations").select("exam_attempt_id").in("exam_attempt_id", attemptIds);
  const have = new Set((existing ?? []).map((e) => e.exam_attempt_id));
  const todo = attemptIds.filter((id) => !have.has(id));
  if (!todo.length) return ok("All submitted attempts already have an evaluator");
  const { data: evaluators } = await admin.from("profiles").select("id").contains("roles", ["evaluator"]).eq("is_active", true);
  if (!evaluators?.length) return fail("No active evaluator accounts. Create one under Users & Roles.");
  const { data: loads } = await admin.from("evaluations").select("evaluator_id").in("evaluator_id", evaluators.map((e) => e.id)).in("status", ["assigned", "in_progress"]);
  const load = new Map<string, number>(evaluators.map((e) => [e.id, 0]));
  (loads ?? []).forEach((l) => l.evaluator_id && load.set(l.evaluator_id, (load.get(l.evaluator_id) ?? 0) + 1));
  const rows = todo.map((attemptId) => {
    const [least] = Array.from(load.entries()).sort((a, b) => a[1] - b[1]);
    load.set(least[0], least[1] + 1);
    return { exam_attempt_id: attemptId, evaluator_id: least[0], status: "assigned" };
  });
  const { error } = await admin.from("evaluations").insert(rows);
  if (error) return fail(error.message);
  await notifyUsers(admin, evaluators.map((e) => e.id), "scripts_assigned", { count: rows.length }, { titleOverride: "New scripts assigned", bodyOverride: `${rows.length} answer scripts were assigned for evaluation. Open your Assigned Scripts queue.`, link: "/evaluator/scripts", channels: ["dashboard", "email"] });
  await audit("admin.exam.evaluators.assign", "exam_schedule", scheduleId, { assigned: rows.length, evaluators: evaluators.length });
  revalidatePath(`/admin/exams/${scheduleId}`);
  return ok(`Assigned ${rows.length} scripts across ${evaluators.length} evaluators`);
}

/* ---------------- Moderation / re-evaluation ---------------- */
const moderateSchema = z.object({ moderated_total: z.coerce.number().min(0), note: z.string().max(1000).optional() });

export async function moderateEvaluation(scheduleId: string, evaluationId: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = moderateSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { data: ev } = await admin.from("evaluations").select("id, re_evaluation_request, exam_attempts(student_id, exams(max_marks, subjects(name)))").eq("id", evaluationId).single();
  if (!ev) return fail("Evaluation not found");
  const att = ev.exam_attempts as unknown as { student_id: string; exams: { max_marks: number; subjects: { name: string } | null } | null } | null;
  if (att?.exams && parsed.data.moderated_total > Number(att.exams.max_marks)) return fail(`Marks exceed max marks (${att.exams.max_marks})`);
  const prev = (ev.re_evaluation_request ?? {}) as Record<string, unknown>;
  const { error } = await admin.from("evaluations").update({
    moderated_total: parsed.data.moderated_total, moderated_by: user.id, status: "moderated",
    re_evaluation_request: Object.keys(prev).length ? { ...prev, resolved_at: new Date().toISOString(), resolved_by: user.id, resolution: parsed.data.note ?? "" } : null,
  }).eq("id", evaluationId);
  if (error) return fail(error.message);
  if (att?.student_id) {
    await notifyUsers(admin, [att.student_id], "re_evaluation_resolved", { subject: att.exams?.subjects?.name ?? "", marks: parsed.data.moderated_total }, {
      titleOverride: `Re-evaluation outcome – ${att.exams?.subjects?.name ?? "exam"}`,
      bodyOverride: `Your answer script has been moderated. Updated external marks: ${parsed.data.moderated_total}. ${parsed.data.note ?? ""}`.trim(),
      link: "/student/results", channels: ["dashboard", "email"],
    });
  }
  await audit("admin.evaluation.moderate", "evaluation", evaluationId, { moderated_total: parsed.data.moderated_total, re_evaluation: Object.keys(prev).length > 0 });
  revalidatePath(`/admin/exams/${scheduleId}`);
  return ok("Evaluation moderated and student notified");
}
