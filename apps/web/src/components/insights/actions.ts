"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/auth";
import { getSessionUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyUsers } from "@/lib/notify";
import { taughtStudentIds } from "@/lib/support/tickets";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const uuid = z.string().uuid();

/** A teacher asks the learner's mentor to step in (task 38). */
export async function sendAdvice(studentId: string, fd: FormData): Promise<Result> {
  const user = await getSessionUser();
  if (!user?.roles.includes("faculty")) return { ok: false, error: "Only teachers can send advice" };
  if (!uuid.safeParse(studentId).success || !(await taughtStudentIds(user.id)).includes(studentId)) return { ok: false, error: "This learner is not in your subjects" };
  const advice = String(fd.get("advice") ?? "").trim();
  if (advice.length < 5) return { ok: false, error: "Write a short note for the mentor" };
  const subjectId = uuid.safeParse(fd.get("subject_id")).success ? String(fd.get("subject_id")) : null;
  const db = createAdminClient();
  const { data: m } = await db.from("mentor_assignments").select("mentor_id").eq("student_id", studentId).eq("active", true).limit(1).maybeSingle();
  if (!m) return { ok: false, error: "This learner has no mentor yet. Raise it with the admin." };
  const { error } = await db.from("mentor_advice").insert({ student_id: studentId, mentor_id: m.mentor_id, faculty_id: user.id, subject_id: subjectId, advice: advice.slice(0, 1000) });
  if (error) return { ok: false, error: error.message };
  const [{ data: st }, { data: sub }] = await Promise.all([
    db.from("profiles").select("full_name").eq("id", studentId).maybeSingle(),
    subjectId ? db.from("subjects").select("code").eq("id", subjectId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  await notifyUsers([m.mentor_id], { templateKey: "mentor_advice", vars: { faculty: user.full_name, student: st?.full_name ?? "a learner", subject: sub?.code ?? "general", message: advice }, link: `/mentor/learners/${studentId}` });
  await logActivity("mentor_advice.send", "profile", studentId);
  revalidatePath(`/faculty/students/${studentId}`);
  return { ok: true, message: "Sent to the mentor" };
}

/** The mentor closes advice with a short note of what was done. */
export async function closeAdvice(id: string, fd: FormData): Promise<Result> {
  const user = await getSessionUser();
  if (!user?.roles.includes("mentor") || !uuid.safeParse(id).success) return { ok: false, error: "Not allowed" };
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  const db = createAdminClient();
  const { data, error } = await db.from("mentor_advice").update({ status: "done", mentor_note: note, closed_at: new Date().toISOString() }).eq("id", id).eq("mentor_id", user.id).eq("status", "open").select("student_id").maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "Already closed" };
  revalidatePath(`/mentor/learners/${data.student_id}`); revalidatePath("/mentor");
  return { ok: true, message: "Marked as done" };
}
