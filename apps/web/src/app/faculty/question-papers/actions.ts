"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { logActivity, requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { decidePaper, evaluatePaper, paperAccess, savePaper, submitPaper, type QpResult } from "@/lib/qp";

const uuid = z.string().uuid();
const paperSchema = z.object({
  id: uuid.optional(), subject_id: uuid, title: z.string().trim().min(3, "Give the paper a title").max(200), duration_minutes: z.coerce.number().int().min(10, "At least 10 minutes").max(600), instructions: z.string().max(4000).default(""),
  sections: z.array(z.object({
    title: z.string().max(100).default(""), instructions: z.string().max(1000).default(""), attempt_count: z.coerce.number().int().min(1).max(100).nullable().default(null),
    questions: z.array(z.object({ type: z.enum(["objective", "subjective"]), text: z.string().max(5000), options: z.array(z.object({ id: z.string().min(1).max(3), text: z.string().max(1000) })).max(8).default([]), correct: z.array(z.string()).max(8).default([]), model_answer: z.string().max(10000).default(""), marks: z.coerce.number().min(0.25, "Assign marks to every question").max(100), co_id: uuid.nullable().default(null) })).max(100),
  })).min(1, "Add at least one section").max(12),
});
const refresh = (id?: string) => { for (const p of ["/faculty/question-papers", "/evaluator/papers", "/admin/question-papers"]) { revalidatePath(p); if (id) revalidatePath(`${p}/${id}`); } };

export async function saveQuestionPaper(input: unknown): Promise<QpResult> {
  const user = await requireRole("faculty");
  const p = paperSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the paper" };
  const r = await savePaper(user, p.data);
  if (r.ok) { await logActivity("question_paper.save", "question_paper", r.id); refresh(r.id); }
  return r;
}
export async function sendForEvaluation(id: string): Promise<QpResult> {
  const user = await requireRole("faculty");
  const r = await submitPaper(user, uuid.parse(id));
  if (r.ok) { await logActivity("question_paper.submit", "question_paper", id); refresh(id); }
  return r;
}
export async function evaluateQuestionPaper(id: string, approve: boolean, remarks: string): Promise<QpResult> {
  const user = await requireRole("evaluator");
  const r = await evaluatePaper(user, uuid.parse(id), !!approve, String(remarks).slice(0, 2000));
  if (r.ok) { await logActivity(approve ? "question_paper.evaluate" : "question_paper.return", "question_paper", id); refresh(id); }
  return r;
}
export async function decideQuestionPaper(id: string, approve: boolean, remarks: string): Promise<QpResult> {
  const user = await requireRole("super_admin");
  const r = await decidePaper(user, uuid.parse(id), !!approve, String(remarks).slice(0, 2000));
  if (r.ok) { await logActivity(approve ? "question_paper.approve" : "question_paper.return", "question_paper", id); refresh(id); }
  return r;
}
export async function deleteQuestionPaper(id: string): Promise<QpResult> {
  const user = await requireRole("faculty");
  const db = createAdminClient();
  const { data: row } = await db.from("question_papers").select("*").eq("id", uuid.parse(id)).maybeSingle();
  if (!row || row.created_by !== user.id || !(await paperAccess(user, row)).edit) return { ok: false, error: "Only your own drafts can be deleted" };
  const { error } = await db.from("question_papers").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  await logActivity("question_paper.delete", "question_paper", id);
  refresh();
  return { ok: true };
}
