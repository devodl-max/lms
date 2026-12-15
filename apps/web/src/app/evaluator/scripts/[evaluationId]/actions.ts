"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/db/types";
import { computeAttemptTotal } from "@/lib/exam/helpers";
import { isObjective } from "@/lib/exam/types";

const Input = z.object({
  evaluationId: z.string().uuid(),
  marks: z.record(z.string().uuid(), z.number().min(0).max(1000)),
  submit: z.boolean().default(false),
});

export type SaveResult = { ok: true; status: string; total: number; auto: number; manual: number } | { ok: false; error: string };

/** Save draft marks (status in_progress) or submit for moderation (status submitted). */
export async function saveEvaluation(input: z.infer<typeof Input>): Promise<SaveResult> {
  const p = Input.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid marks" };
  const user = await requireRole("evaluator");
  const admin = createAdminClient();
  const { data: ev } = await admin.from("evaluations").select("id, evaluator_id, status, exam_attempts(id, paper_id, auto_score)").eq("id", p.data.evaluationId).maybeSingle();
  if (!ev) return { ok: false, error: "Evaluation not found" };
  const isSuper = user.roles.includes("super_admin");
  if (ev.evaluator_id !== user.id && !isSuper) return { ok: false, error: "This script is not assigned to you" };
  if (!["assigned", "in_progress"].includes(ev.status)) return { ok: false, error: `Script is already ${ev.status.replace("_", " ")}` };
  const attempt = ev.exam_attempts as unknown as { id: string; paper_id: string | null; auto_score: number | null } | null;
  if (!attempt?.paper_id) return { ok: false, error: "Attempt has no paper" };

  // Validate every mark against its question's max and only accept subjective questions.
  const { data: paper } = await admin.from("papers").select("question_ids").eq("id", attempt.paper_id).maybeSingle();
  const { data: qs } = await admin.from("question_bank").select("id, type, marks").in("id", paper?.question_ids ?? []);
  const subjective = new Map((qs ?? []).filter((q) => !isObjective(q.type)).map((q) => [q.id, Number(q.marks ?? 1)]));
  const marks: Record<string, number> = {};
  for (const [qid, m] of Object.entries(p.data.marks)) {
    const max = subjective.get(qid);
    if (max === undefined) continue;
    if (m > max) return { ok: false, error: `Marks for a question exceed its maximum of ${max}` };
    marks[qid] = Math.round(m * 2) / 2; // half-mark precision
  }
  if (p.data.submit) {
    const missing = [...subjective.keys()].filter((qid) => marks[qid] === undefined);
    if (missing.length) return { ok: false, error: `Enter marks for all ${subjective.size} subjective questions (${missing.length} missing)` };
  }
  const totals = await computeAttemptTotal({ marks: marks as Json, auto_score: attempt.auto_score, exam_attempt_id: attempt.id });
  const status = p.data.submit ? "submitted" : "in_progress";
  const { error } = await admin.from("evaluations").update({ marks: marks as Json, total: totals.total, status, updated_at: new Date().toISOString() }).eq("id", ev.id);
  if (error) return { ok: false, error: error.message };
  await logActivity("exam.evaluate", "evaluation", ev.id, { status, total: totals.total, manual: totals.manual, auto: totals.auto, questions: Object.keys(marks).length });
  revalidatePath(`/evaluator/scripts/${ev.id}`);
  revalidatePath("/evaluator/scripts");
  revalidatePath("/evaluator");
  return { ok: true, status, ...totals };
}
