import "server-only";
/** Server-only helpers for the student exam flow (used by pages and server actions under /exam). */
import { createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import type { Json, Tables } from "@/lib/db/types";
import { assignEvaluator, ensureProctoringSession, gradeAttemptObjective, appendFlag, newFlagId } from "./helpers";
import { getProctoring, toAdapterConfig, withSession } from "./proctoring";
import { isEntryOpen } from "./time";
import { toRoomQuestion, type RoomQuestion } from "./types";

export type ExamRow = Tables<"exams"> & { subjects: { code: string; name: string } | null; exam_schedules: { name: string; type: string } | null };
export type AttemptRow = Tables<"exam_attempts">;

export async function loadExam(examId: string): Promise<ExamRow | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("exams").select("*, subjects(code, name), exam_schedules(name, type)").eq("id", examId).maybeSingle();
  return (data as unknown as ExamRow) ?? null;
}

export async function loadOwnAttempt(examId: string, studentId: string): Promise<AttemptRow | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("exam_attempts").select("*").eq("exam_id", examId).eq("student_id", studentId).maybeSingle();
  return data ?? null;
}

export async function loadAttemptById(attemptId: string): Promise<(AttemptRow & { exams: ExamRow | null }) | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("exam_attempts").select("*, exams(*, subjects(code, name), exam_schedules(name, type))").eq("id", attemptId).maybeSingle();
  return (data as unknown as AttemptRow & { exams: ExamRow | null }) ?? null;
}

export function examTitle(exam: ExamRow) {
  return `${exam.subjects?.name ?? "Exam"}${exam.exam_schedules?.name ? ` · ${exam.exam_schedules.name}` : ""}`;
}

/** Create the student's attempt row (status not_started) when they open the pre-exam checks. */
export async function ensureAttempt(exam: ExamRow, studentId: string): Promise<{ attempt: AttemptRow | null; reason?: string }> {
  const existing = await loadOwnAttempt(exam.id, studentId);
  if (existing) return { attempt: existing };
  if (!isEntryOpen(exam)) return { attempt: null, reason: "window" };
  const admin = createAdminClient();
  const { data: reg } = await admin.from("exam_registrations").select("id").eq("exam_id", exam.id).eq("student_id", studentId).maybeSingle();
  if (!reg) return { attempt: null, reason: "unregistered" };
  const { data, error } = await admin.from("exam_attempts").insert({ exam_id: exam.id, student_id: studentId, status: "not_started", answers: {}, scratchpad_data: {}, flags: [] }).select("*").single();
  if (error) {
    // Unique race: fetch again.
    const again = await loadOwnAttempt(exam.id, studentId);
    return { attempt: again, reason: again ? undefined : error.message };
  }
  return { attempt: data };
}

/** Pick the paper for an attempt: random set from `paper_ids`, else `paper_id`. */
export function choosePaper(exam: ExamRow): string | null {
  const sets = (exam.paper_ids ?? []).filter(Boolean);
  if (sets.length) return sets[Math.floor(Math.random() * sets.length)] ?? null;
  return exam.paper_id ?? null;
}

/** Load the attempt's paper questions WITHOUT answer keys, in paper order. */
export async function loadRoomQuestions(paperId: string | null, seed: string): Promise<{ questions: RoomQuestion[]; totalMarks: number; paperTitle: string | null }> {
  if (!paperId) return { questions: [], totalMarks: 0, paperTitle: null };
  const admin = createAdminClient();
  const { data: paper } = await admin.from("papers").select("id, title, question_ids, total_marks").eq("id", paperId).maybeSingle();
  const ids = paper?.question_ids ?? [];
  if (!ids.length) return { questions: [], totalMarks: 0, paperTitle: paper?.title ?? null };
  const { data: rows } = await admin.from("question_bank").select("id, type, marks, difficulty, body").in("id", ids);
  const byId = new Map((rows ?? []).map((r) => [r.id, r]));
  const questions = ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => !!r).map((r) => toRoomQuestion(r, seed));
  const totalMarks = Number(paper?.total_marks ?? questions.reduce((s, q) => s + q.marks, 0));
  return { questions, totalMarks, paperTitle: paper?.title ?? null };
}

/**
 * Finalise an attempt: mark submitted, auto-grade, queue evaluation, end proctoring.
 * Safe to call twice (returns early when already finished).
 */
export async function finalizeAttempt(attemptId: string, reason: "manual" | "auto" | "expired" | "terminated", opts?: { actorId?: string; terminateReason?: string }) {
  const admin = createAdminClient();
  const full = await loadAttemptById(attemptId);
  if (!full || !full.exams) return { ok: false as const, error: "Attempt not found" };
  if (["submitted", "terminated", "auto_submitted"].includes(full.status)) return { ok: true as const, already: true };
  const exam = full.exams;
  const status = reason === "terminated" ? "terminated" : "submitted";
  const now = new Date().toISOString();
  // Atomic claim: of a manual submit, the auto-submit and a proctor's terminate arriving together, exactly one proceeds.
  const { data: claimed } = await admin.rpc("claim_exam_submit", { p_attempt_id: attemptId, p_status: status, p_reason: reason });
  if (!claimed) return { ok: true as const, already: true };

  // Objective auto-grading: DB function (strict) then the tolerant grader; keep the higher, consistent score.
  let autoScore = 0;
  try {
    const { data } = await admin.rpc("auto_grade_exam_attempt", { p_attempt_id: attemptId });
    autoScore = Number(data ?? 0);
  } catch {
    /* fall through to TS grader */
  }
  try {
    const g = await gradeAttemptObjective(attemptId);
    if (g.total > autoScore) {
      autoScore = g.total;
      await admin.from("exam_attempts").update({ auto_score: autoScore }).eq("id", attemptId);
    }
  } catch {
    /* keep DB score */
  }

  // Evaluator queue for subjective questions (no-op for fully objective papers).
  let evaluation: Awaited<ReturnType<typeof assignEvaluator>> = null;
  try {
    // A terminated attempt (suspected malpractice) is not sent for marking; its result is withheld for the UFM committee.
    evaluation = reason === "terminated" ? null : await assignEvaluator(attemptId);
  } catch {
    evaluation = null;
  }

  // Proctoring: end the vendor session, persist the recording ref, make sure the retention row exists.
  const sessionId = await ensureProctoringSession({ attemptId, examStartsAt: exam.starts_at, vendor: (await getProctoring()).name });
  try {
    const { data: ps } = await admin.from("proctoring_sessions").select("session_ref").eq("id", sessionId).maybeSingle();
    const { result } = await withSession(attemptId, full.student_id, ps?.session_ref, (p, ref) => p.endSession(ref), toAdapterConfig(exam.proctoring_config, exam.duration_minutes));
    await admin.from("proctoring_sessions").update({ video_ref: result.videoRef ?? null }).eq("id", sessionId);
  } catch {
    /* mock session may be gone; recording ref stays null */
  }
  if (reason === "terminated") {
    await appendFlag(attemptId, { id: newFlagId(), type: "terminated", severity: "high", at: now, note: opts?.terminateReason ?? "Terminated by proctor", source: "proctor", meta: { by: opts?.actorId } }, exam.starts_at);
  }

  await logActivity(reason === "terminated" ? "exam.terminate" : "exam.submit", "exam_attempt", attemptId, { reason, auto_score: autoScore, evaluation_id: evaluation?.evaluationId ?? null, terminate_reason: opts?.terminateReason }, opts?.actorId ? { userId: opts.actorId } : undefined);
  return { ok: true as const, autoScore, evaluationId: evaluation?.evaluationId ?? null, status };
}
