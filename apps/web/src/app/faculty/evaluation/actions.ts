"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubject, fail, okay, requireFaculty, type ActionResult } from "@/lib/faculty/guard";
import { notifyUser } from "@/lib/faculty/notify";
import type { Json } from "@/lib/db/types";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : (e as Error).message); }
};

async function loadEvaluation(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("evaluations").select("*, attempt:exam_attempts(id, student_id, exam:exams(id, subject_id, max_marks, subject:subjects(code, name)))").eq("id", id).maybeSingle();
  if (!data?.attempt?.exam) throw new Error("Evaluation not found");
  await assertSubject(data.attempt.exam.subject_id);
  return data;
}

/** Faculty moderation: adjust the evaluator's total (optionally per-question) and set status 'moderated'. */
export async function moderateEvaluation(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: z.string().uuid(), moderated_total: z.coerce.number().min(0), marks: z.record(z.string(), z.coerce.number().min(0)).optional(), note: z.string().max(1000).default("") }).parse(input);
    const user = await requireFaculty();
    const ev = await loadEvaluation(p.id);
    if (!["submitted", "re_evaluation", "moderated"].includes(ev.status)) return fail(`Cannot moderate an evaluation in status "${ev.status}"`);
    const max = Number(ev.attempt!.exam!.max_marks);
    if (p.moderated_total > max) return fail(`Total exceeds exam maximum ${max}`);
    // Writes go through the service role after the subject check (evaluations are read-only over the API).
    const db = createAdminClient();
    const req = (ev.re_evaluation_request as Record<string, unknown> | null) ?? null;
    const { error } = await db.from("evaluations").update({ moderated_total: p.moderated_total, moderated_by: user.id, status: "moderated", marks: p.marks ?? ev.marks, re_evaluation_request: ev.status === "re_evaluation" ? { ...(req ?? {}), resolved_at: new Date().toISOString(), resolved_by: user.id, resolution: p.note, outcome_total: p.moderated_total } as Json : (req as Json | null) }).eq("id", p.id);
    if (error) return fail(error.message);
    // A re-evaluation outcome updates the published result, SGPA and CGPA straight away.
    const { data: newTotal } = ev.status === "re_evaluation" ? await db.rpc("apply_re_evaluation", { p_evaluation_id: p.id }) : { data: null };
    await logActivity("evaluation.moderate", "evaluation", p.id, { from: ev.total, to: p.moderated_total, was: ev.status, note: p.note, subject_total: newTotal });
    if (ev.status === "re_evaluation") await notifyUser(ev.attempt!.student_id, { type: "re_evaluation_resolved", title: `Re-evaluation resolved: ${ev.attempt!.exam!.subject?.code ?? ""}`, body: `Exam marks ${p.moderated_total} / ${max}${newTotal != null ? ` · subject total now ${newTotal}` : ""}. ${p.note}`.trim(), link: "/student/results", channels: ["dashboard", "email"] });
    revalidatePath("/faculty/evaluation");
    return okay();
  });
}

/** Resolve a re-evaluation request without changing marks (reject). */
export async function rejectReEvaluation(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: z.string().uuid(), note: z.string().min(3).max(1000) }).parse(input);
    const user = await requireFaculty();
    const ev = await loadEvaluation(p.id);
    if (ev.status !== "re_evaluation") return fail("Not a re-evaluation request");
    const db = createAdminClient();
    const req = (ev.re_evaluation_request as Record<string, unknown> | null) ?? {};
    const total = ev.moderated_total ?? ev.total ?? 0;
    const { error } = await db.from("evaluations").update({ status: "moderated", moderated_by: user.id, moderated_total: total, re_evaluation_request: { ...req, resolved_at: new Date().toISOString(), resolved_by: user.id, resolution: p.note, outcome: "rejected", outcome_total: total } }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("evaluation.reevaluation_reject", "evaluation", p.id, { note: p.note });
    await notifyUser(ev.attempt!.student_id, { type: "re_evaluation_resolved", title: "Re-evaluation request reviewed", body: `Marks unchanged (${total}). ${p.note}`, link: "/student/results", channels: ["dashboard", "email"] });
    revalidatePath("/faculty/evaluation");
    return okay();
  });
}
