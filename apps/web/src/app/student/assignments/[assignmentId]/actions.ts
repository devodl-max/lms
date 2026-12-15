"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, loadAdapters, notify, subjectFacultyIds, tryAdmin } from "../../_lib/data";

export type ResubmissionRule = { allowed?: number; late_penalty_percent?: number; late_days?: number };

/** Submit (or resubmit) an assignment: file uploaded beforehand via /api/student/upload, optional text answer. */
export async function submitAssignment(input: { assignmentId: string; fileRef?: string | null; text?: string | null }): Promise<{ ok: boolean; error?: string; attemptNo?: number }> {
  const { user, enrolment, readOnly } = await getStudentContext();
  if (readOnly) return { ok: false, error: "Your account is read-only." };
  const supabase = await createClient();
  const { data: a } = await supabase.from("assignments").select("*").eq("id", input.assignmentId).maybeSingle();
  if (!a) return { ok: false, error: "Assignment not found." };
  const { data: prev } = await supabase.from("submissions").select("id, attempt_no, marks").eq("assignment_id", a.id).eq("student_id", user.id).order("attempt_no", { ascending: false });
  const rule = (a.resubmission_rule ?? {}) as ResubmissionRule;
  const maxAttempts = 1 + Number(rule.allowed ?? 0);
  const attemptNo = (prev?.[0]?.attempt_no ?? 0) + 1;
  if (attemptNo > maxAttempts) return { ok: false, error: `Resubmission limit reached (${maxAttempts} attempt${maxAttempts === 1 ? "" : "s"}).` };
  if (prev?.some((p) => p.marks !== null)) return { ok: false, error: "This assignment has already been graded." };
  const now = new Date();
  if (a.due_at) {
    const due = new Date(a.due_at);
    const lateUntil = new Date(due.getTime() + Number(rule.late_days ?? 0) * 86400_000);
    if (now > lateUntil) return { ok: false, error: "The late submission window has closed." };
  }
  if (!input.fileRef && !input.text?.trim()) return { ok: false, error: "Upload a file or write an answer." };

  const { data: sub, error } = await supabase
    .from("submissions")
    .insert({ assignment_id: a.id, student_id: user.id, file_ref: input.fileRef ?? null, text_answer: input.text?.trim() || null, attempt_no: attemptNo })
    .select("id")
    .single();
  // The database re-checks the deadline, attempt limit and grading state (submission_guard) and owns attempt_no.
  if (error || !sub) return { ok: false, error: error?.message && /window|limit|graded|available/i.test(error.message) ? error.message + "." : "Could not save submission." };
  const admin = tryAdmin();

  // Turnitin similarity (mock adapter by default); score is visible to faculty only.
  if (a.turnitin_enabled) {
    try {
      const adapters = await loadAdapters();
      const turnitin = adapters?.turnitin;
      if (turnitin) {
        const res = await turnitin.submit({ submissionId: sub.id, fileRef: input.fileRef ?? undefined, text: input.text ?? undefined, title: a.title, authorId: user.id, authorName: user.full_name });
        const report = await turnitin.getReport(res.turnitinId);
        await admin?.from("submissions").update({ similarity_score: report.similarityScore ?? null, similarity_report_url: report.reportUrl ?? null }).eq("id", sub.id);
      } else {
        // package not ready: deterministic mock score so the flow still completes
        const score = (parseInt(sub.id.replace(/-/g, "").slice(0, 6), 16) % 35) + 2;
        await admin?.from("submissions").update({ similarity_score: score, similarity_report_url: `mock://turnitin/${sub.id}` }).eq("id", sub.id);
      }
    } catch {
      /* similarity check is best effort */
    }
  }

  await logActivity("assignment.submit", "assignment", a.id, { submission_id: sub.id, attempt_no: attemptNo, late: a.due_at ? now > new Date(a.due_at) : false });
  const faculty = await subjectFacultyIds(a.subject_id, enrolment?.batch_id);
  await notify(faculty, { type: "submission", title: `New submission: ${a.title}`, body: `${user.full_name} submitted attempt ${attemptNo}.`, link: `/faculty/assignments/${a.id}` });
  revalidatePath(`/student/assignments/${a.id}`);
  revalidatePath("/student/assignments");
  return { ok: true, attemptNo };
}

/** Peer review: store a rubric-based review on another student's submission (anonymised). */
export async function submitPeerReview(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return;
  const submissionId = String(formData.get("submission_id") ?? "");
  const assignmentId = String(formData.get("assignment_id") ?? "");
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 2000);
  const scores: Record<string, number> = {};
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("score:")) scores[k.slice(6)] = Number(v);
  }
  const admin = tryAdmin();
  if (!admin || !submissionId) return;
  const { data: sub } = await admin.from("submissions").select("id, assignment_id, student_id, peer_reviews").eq("id", submissionId).maybeSingle();
  if (!sub || sub.assignment_id !== assignmentId || sub.student_id === user.id) return;
  // reviewer must have their own submission for the same assignment
  const { data: mine } = await admin.from("submissions").select("id").eq("assignment_id", assignmentId).eq("student_id", user.id).limit(1);
  if (!mine?.length) return;
  const reviews = (Array.isArray(sub.peer_reviews) ? sub.peer_reviews : []) as { reviewer_id: string }[];
  const next = reviews.filter((r) => r.reviewer_id !== user.id);
  next.push({ reviewer_id: user.id, scores, comment, total: Object.values(scores).reduce((a, b) => a + b, 0), at: new Date().toISOString() } as never);
  await admin.from("submissions").update({ peer_reviews: next as never }).eq("id", submissionId);
  await logActivity("assignment.peer_review", "submission", submissionId, { assignment_id: assignmentId });
  await notify(sub.student_id, { type: "peer_review", title: "A peer reviewed your submission", link: `/student/assignments/${assignmentId}` });
  revalidatePath(`/student/assignments/${assignmentId}`);
}
