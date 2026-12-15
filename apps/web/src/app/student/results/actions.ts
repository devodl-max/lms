"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, tryAdmin, notify, adminUserIds } from "../_lib/data";

const back = (code: string) => redirect(`/student/results?reeval=${code}`);

/**
 * Re-evaluation request for a failed subject: one request per result, within the window after publication
 * (platform setting re_evaluation_window_days, default 15). Marks the latest evaluation and notifies admins.
 */
export async function requestReEvaluation(formData: FormData) {
  const { user, enrolment, readOnly } = await getStudentContext();
  const subjectId = String(formData.get("subject_id") ?? "");
  const batchSemesterId = String(formData.get("batch_semester_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (readOnly) back("readonly");
  if (!subjectId || !batchSemesterId || !enrolment) back("error");
  if (reason.length < 10) back("reason");
  const supabase = await createClient();
  const admin = tryAdmin();
  if (!admin || !enrolment) return back("error");
  // ownership: the result row must belong to my enrolment and be a published one
  const { data: result } = await supabase.from("results").select("id, status").eq("enrolment_id", enrolment.id).eq("subject_id", subjectId).eq("batch_semester_id", batchSemesterId).eq("published", true).maybeSingle();
  if (!result) return back("error");
  const [{ data: bsRow }, { data: win }] = await Promise.all([
    admin.from("batch_semesters").select("results_published_at").eq("id", batchSemesterId).maybeSingle(),
    admin.from("platform_settings").select("value").eq("key", "re_evaluation_window_days").maybeSingle(),
  ]);
  const days = Number(win?.value ?? 15) || 15;
  if (!bsRow?.results_published_at || Date.now() > new Date(bsRow.results_published_at).getTime() + days * 86_400_000) return back("closed");
  // latest exam attempt for this subject in this batch-semester
  const { data: exams } = await admin.from("exams").select("id, exam_schedules!inner(batch_semester_id)").eq("subject_id", subjectId).eq("exam_schedules.batch_semester_id", batchSemesterId);
  const examIds = (exams ?? []).map((e) => e.id);
  const { data: attempt } = examIds.length ? await admin.from("exam_attempts").select("id").eq("student_id", user.id).in("exam_id", examIds).order("submitted_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle() : { data: null };
  const request = { requested_by: user.id, reason, requested_at: new Date().toISOString(), result_id: result.id };
  if (attempt) {
    const { data: ev } = await admin.from("evaluations").select("id, status, re_evaluation_request").eq("exam_attempt_id", attempt.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    // One request per result: an open or already-reviewed request cannot be reopened.
    const prior = (ev?.re_evaluation_request ?? null) as { result_id?: string; resolved_at?: string } | null;
    if (ev?.status === "re_evaluation") return back("open");
    if (prior?.result_id === result.id && prior.resolved_at) return back("done");
    if (ev) await admin.from("evaluations").update({ status: "re_evaluation", re_evaluation_request: request as never }).eq("id", ev.id);
    else await admin.from("evaluations").insert({ exam_attempt_id: attempt.id, status: "re_evaluation", re_evaluation_request: request as never });
  } else {
    // no exam attempt on record: still raise a ticket so admins can act
    await supabase.from("support_tickets").insert({ user_id: user.id, category: "re_evaluation", subject: `Re-evaluation request (${subjectId.slice(0, 8)})`, body: reason });
  }
  await logActivity("result.re_evaluation_request", "result", result.id, { subject_id: subjectId, batch_semester_id: batchSemesterId });
  await notify(await adminUserIds(), { type: "re_evaluation", title: `Re-evaluation request · ${enrolment.enrolment_id}`, body: reason, link: "/admin/results", payload: { student_id: user.id, subject_id: subjectId } });
  revalidatePath("/student/results");
  back("sent");
}
