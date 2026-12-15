import "server-only";
/**
 * Exam helpers shared with faculty/admin moderation (owned by other agents). Reuse these instead of re-implementing:
 *
 *  - `assignEvaluator(attemptId)`      → creates (or returns) the `evaluations` row for a submitted attempt whose paper has
 *                                          subjective questions, picking the least-loaded active evaluator. Returns
 *                                          `{ evaluationId, evaluatorId } | null` (null when the paper is fully objective).
 *  - `computeAttemptTotal(evaluation)` → `auto_score` (objective, from `exam_attempts`) + sum of the evaluator's `marks` JSON.
 *                                          Pass `{ marks, exam_attempt_id }` or `{ marks, auto_score }`; returns `{ auto, manual, total }`.
 *  - `ensureProctoringSession(...)`    → inserts the `proctoring_sessions` row (retention 5 years from the exam date) if missing.
 *  - `appendFlag(...)`                 → appends one flag to both `exam_attempts.flags` and `proctoring_sessions.flags`.
 *
 * All helpers use the service-role client; callers must have checked the caller's role already.
 */
import { addYears, formatISO } from "date-fns";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyUser } from "@/lib/notify";
import type { Json } from "@/lib/db/types";
import { gradeObjective } from "./grading";
import { isObjective, parseFlags, type AnswerMap, type AttemptFlag } from "./types";

/** Years proctoring/exam data is kept before `purge_expired_data` may touch it (UGC: minimum 5). */
export const EXAM_RETENTION_YEARS = 5;

export async function assignEvaluator(attemptId: string): Promise<{ evaluationId: string; evaluatorId: string | null } | null> {
  const admin = createAdminClient();
  const { data: existing } = await admin.from("evaluations").select("id, evaluator_id").eq("exam_attempt_id", attemptId).maybeSingle();
  if (existing) return { evaluationId: existing.id, evaluatorId: existing.evaluator_id };

  const { data: attempt } = await admin.from("exam_attempts").select("id, paper_id").eq("id", attemptId).maybeSingle();
  if (!attempt?.paper_id) return null;
  const { data: paper } = await admin.from("papers").select("question_ids").eq("id", attempt.paper_id).maybeSingle();
  const ids = paper?.question_ids ?? [];
  if (!ids.length) return null;
  const { data: qs } = await admin.from("question_bank").select("id, type").in("id", ids);
  const hasSubjective = (qs ?? []).some((q) => !isObjective(q.type));
  if (!hasSubjective) return null;

  const { data: evaluators } = await admin.from("profiles").select("id").contains("roles", ["evaluator"]).eq("is_active", true);
  let evaluatorId: string | null = null;
  if (evaluators?.length) {
    const { data: open } = await admin.from("evaluations").select("evaluator_id").in("status", ["assigned", "in_progress"]).in("evaluator_id", evaluators.map((e) => e.id));
    const load = new Map<string, number>(evaluators.map((e) => [e.id, 0]));
    for (const o of open ?? []) if (o.evaluator_id) load.set(o.evaluator_id, (load.get(o.evaluator_id) ?? 0) + 1);
    evaluatorId = [...load.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  }
  const { data: row, error } = await admin.from("evaluations").insert({ exam_attempt_id: attemptId, evaluator_id: evaluatorId, status: "assigned", marks: {} }).select("id").single();
  if (error) throw new Error(error.message);
  if (evaluatorId) {
    try {
      await notifyUser({ userId: evaluatorId, templateKey: "evaluation_assigned", vars: { script: row.id.slice(0, 8).toUpperCase() }, link: `/evaluator/scripts/${row.id}` });
    } catch {
      /* best-effort */
    }
  }
  return { evaluationId: row.id, evaluatorId };
}

export async function computeAttemptTotal(evaluation: { marks: Json | null; exam_attempt_id?: string; auto_score?: number | string | null }): Promise<{ auto: number; manual: number; total: number }> {
  let auto = Number(evaluation.auto_score ?? NaN);
  if (!Number.isFinite(auto) && evaluation.exam_attempt_id) {
    const admin = createAdminClient();
    const { data } = await admin.from("exam_attempts").select("auto_score").eq("id", evaluation.exam_attempt_id).maybeSingle();
    auto = Number(data?.auto_score ?? 0);
  }
  if (!Number.isFinite(auto)) auto = 0;
  const marks = evaluation.marks && typeof evaluation.marks === "object" && !Array.isArray(evaluation.marks) ? (evaluation.marks as Record<string, Json | undefined>) : {};
  const manual = Object.values(marks).reduce<number>((s, v) => s + (Number.isFinite(Number(v)) ? Number(v) : 0), 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { auto: r2(auto), manual: r2(manual), total: r2(auto + manual) };
}

/** Objective score for an attempt using the tolerant grader (same result the DB function aims for). */
export async function gradeAttemptObjective(attemptId: string) {
  const admin = createAdminClient();
  const { data: attempt } = await admin.from("exam_attempts").select("id, paper_id, answers").eq("id", attemptId).maybeSingle();
  if (!attempt?.paper_id) return { total: 0, maxObjective: 0, perQuestion: {} };
  const { data: paper } = await admin.from("papers").select("question_ids").eq("id", attempt.paper_id).maybeSingle();
  const ids = paper?.question_ids ?? [];
  if (!ids.length) return { total: 0, maxObjective: 0, perQuestion: {} };
  const { data: qs } = await admin.from("question_bank").select("id, type, marks, body, answer").in("id", ids);
  return gradeObjective(qs ?? [], (attempt.answers ?? {}) as AnswerMap);
}

export async function ensureProctoringSession(opts: { attemptId: string; examStartsAt: string; sessionRef?: string | null; vendor?: string }) {
  const admin = createAdminClient();
  const { data: existing } = await admin.from("proctoring_sessions").select("id, session_ref").eq("exam_attempt_id", opts.attemptId).maybeSingle();
  if (existing) {
    if (opts.sessionRef && existing.session_ref !== opts.sessionRef) await admin.from("proctoring_sessions").update({ session_ref: opts.sessionRef }).eq("id", existing.id);
    return existing.id;
  }
  const retention = formatISO(addYears(new Date(opts.examStartsAt), EXAM_RETENTION_YEARS), { representation: "date" });
  const { data, error } = await admin
    .from("proctoring_sessions")
    .insert({ exam_attempt_id: opts.attemptId, vendor: opts.vendor ?? "mock", session_ref: opts.sessionRef ?? null, retention_until: retention, flags: [], proctor_notes: [] })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** Append a flag to the attempt and its proctoring session (creates the session row when missing). */
export async function appendFlag(attemptId: string, flag: AttemptFlag, examStartsAt?: string) {
  const admin = createAdminClient();
  const { data: attempt } = await admin.from("exam_attempts").select("id, exams(starts_at)").eq("id", attemptId).maybeSingle();
  if (!attempt) return;
  const startsAt = examStartsAt ?? (attempt.exams as { starts_at: string } | null)?.starts_at ?? new Date().toISOString();
  await ensureProctoringSession({ attemptId, examStartsAt: startsAt });
  // One atomic append on both rows (migration 0019): simultaneous events no longer overwrite each other.
  const { data: count } = await admin.rpc("append_exam_flag", { p_attempt_id: attemptId, p_flag: flag as unknown as Json });
  return Number(count ?? 0);
}

export function newFlagId() {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
