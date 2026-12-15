"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { registrationState } from "@/lib/exam/time";
import { notifyUser } from "@/lib/notify";

const RegisterInput = z.object({ scheduleId: z.string().uuid() });

export type ActionResult = { ok: true; message: string; hallTicketNo?: string } | { ok: false; error: string };

/** Register the signed-in student for every exam in a schedule and issue a hall ticket number. */
export async function registerForSchedule(input: z.infer<typeof RegisterInput>): Promise<ActionResult> {
  const parsed = RegisterInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };
  const user = await requireRole("student");
  const admin = createAdminClient();

  const { data: schedule } = await admin
    .from("exam_schedules")
    .select("id, name, type, registration_open, registration_close, batch_semester_id, batch_semesters(batch_id, batches(program_id, programs(code)))")
    .eq("id", parsed.data.scheduleId)
    .maybeSingle();
  if (!schedule) return { ok: false, error: "Exam schedule not found" };
  const bs = schedule.batch_semesters as unknown as { batch_id: string; batches: { program_id: string; programs: { code: string } | null } | null } | null;
  if (!bs) return { ok: false, error: "Schedule is not linked to a batch" };

  const { data: enrolment } = await admin
    .from("enrolments")
    .select("id, status, program_id")
    .eq("student_id", user.id)
    .eq("batch_id", bs.batch_id)
    .maybeSingle();
  if (!enrolment) return { ok: false, error: "You are not enrolled in this batch" };
  if (["SUSPENDED", "WITHDRAWN"].includes(enrolment.status)) return { ok: false, error: `Registration is not allowed while your status is ${enrolment.status}` };

  const { data: exams } = await admin.from("exams").select("id, starts_at").eq("exam_schedule_id", schedule.id).order("starts_at");
  if (!exams?.length) return { ok: false, error: "No exams have been scheduled yet" };
  const state = registrationState(schedule, exams[0]?.starts_at ?? null);
  if (state !== "open") return { ok: false, error: state === "upcoming" ? "Registration has not opened yet" : "Registration window has closed" };

  const { data: existing } = await admin.from("exam_registrations").select("exam_id, hall_ticket_no").eq("student_id", user.id).in("exam_id", exams.map((e) => e.id));
  const have = new Set((existing ?? []).map((r) => r.exam_id));
  const missing = exams.filter((e) => !have.has(e.id));
  if (!missing.length) return { ok: true, message: "You are already registered", hallTicketNo: existing?.[0]?.hall_ticket_no };

  // Hall ticket number: HT/<year>/<program>/<seq 4>, one number per student per schedule.
  let hallTicketNo = existing?.[0]?.hall_ticket_no;
  if (!hallTicketNo) {
    const year = new Date(exams[0]!.starts_at).getFullYear();
    const code = bs.batches?.programs?.code ?? "GEN";
    const prefix = `HT/${year}/${code}/`;
    // Atomic counter (migration 0019): two learners registering at once never share a number.
    const { data: next, error: htErr } = await admin.rpc("next_hall_ticket_no", { p_prefix: prefix });
    if (htErr || !next) return { ok: false, error: "Could not issue a hall ticket number. Please try again." };
    hallTicketNo = next;
  }

  const { error } = await admin.from("exam_registrations").insert(missing.map((e) => ({ exam_id: e.id, student_id: user.id, hall_ticket_no: hallTicketNo! })));
  if (error) return { ok: false, error: error.message };

  if (["ENROLLED", "ACTIVE", "BACKLOG"].includes(enrolment.status)) {
    await admin.rpc("transition_enrolment", { p_enrolment_id: enrolment.id, p_to: "EXAM_REGISTERED", p_reason: `Registered for ${schedule.name}`, p_actor: user.id });
  }
  try {
    await notifyUser({ userId: user.id, templateKey: "exam_registered", vars: { name: user.full_name, exam: schedule.name, hall_ticket: hallTicketNo }, link: "/student/exams" });
  } catch {
    /* notification is best-effort */
  }
  await logActivity("exam.register", "exam_schedule", schedule.id, { hall_ticket_no: hallTicketNo, exams: missing.length });
  revalidatePath("/student/exams");
  return { ok: true, message: `Registered. Hall ticket ${hallTicketNo}`, hallTicketNo };
}
