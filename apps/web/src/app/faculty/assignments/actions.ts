"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubject, chapterSubjectId, fail, okay, requireFaculty, type ActionResult } from "@/lib/faculty/guard";
import { turnitinReport } from "@/lib/faculty/adapters";
import { notifyUser } from "@/lib/faculty/notify";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as Error).message); }
};
const uuid = z.string().uuid();

const assignmentSchema = z.object({
  id: uuid.optional(),
  subject_id: uuid,
  chapter_id: uuid.nullable().default(null),
  title: z.string().min(3).max(200),
  instructions: z.string().max(20000).default(""),
  rubric: z.array(z.object({ criterion: z.string().min(1).max(200), max: z.coerce.number().min(0).max(1000) })).max(30).default([]),
  due_at: z.string().datetime({ offset: true }).nullable().default(null),
  resubmission_rule: z.object({ allowed: z.coerce.number().int().min(0).max(10).default(1), late_days: z.coerce.number().int().min(0).max(60).default(3), late_penalty_percent: z.coerce.number().min(0).max(100).default(10) }).default({ allowed: 1, late_days: 3, late_penalty_percent: 10 }),
  turnitin_enabled: z.boolean().default(true),
  peer_review: z.boolean().default(false),
  group_assignment: z.boolean().default(false),
  max_marks: z.coerce.number().min(1).max(1000).default(100),
});
export type AssignmentInput = z.infer<typeof assignmentSchema>;

export async function saveAssignment(input: unknown) {
  return wrap(async () => {
    const a = assignmentSchema.parse(input);
    const user = await requireFaculty(); await assertSubject(a.subject_id);
    if (a.chapter_id && (await chapterSubjectId(a.chapter_id)) !== a.subject_id) return fail("Chapter not in subject");
    const rubricTotal = a.rubric.reduce((s, r) => s + r.max, 0);
    if (a.rubric.length && Math.abs(rubricTotal - a.max_marks) > 0.001) return fail(`Rubric totals ${rubricTotal} but max marks is ${a.max_marks}`);
    const supabase = await createClient();
    const row = { subject_id: a.subject_id, chapter_id: a.chapter_id, title: a.title, instructions: a.instructions || null, rubric: a.rubric, due_at: a.due_at, resubmission_rule: a.resubmission_rule, turnitin_enabled: a.turnitin_enabled, peer_review: a.peer_review, group_assignment: a.group_assignment, max_marks: a.max_marks };
    if (a.id) {
      const { error } = await supabase.from("assignments").update(row).eq("id", a.id);
      if (error) return fail(error.message);
      await logActivity("assignment.update", "assignment", a.id, { title: a.title });
      revalidatePath("/faculty/assignments"); revalidatePath(`/faculty/assignments/${a.id}`);
      return okay({ id: a.id });
    }
    const { data, error } = await supabase.from("assignments").insert({ ...row, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("assignment.create", "assignment", data.id, { title: a.title, subject_id: a.subject_id });
    revalidatePath("/faculty/assignments");
    return okay({ id: data.id });
  });
}

export async function deleteAssignment(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireFaculty();
    const supabase = await createClient();
    const { count } = await supabase.from("submissions").select("id", { count: "exact", head: true }).eq("assignment_id", p.id);
    if (count) return fail("Cannot delete: students have submitted work");
    const { error } = await supabase.from("assignments").delete().eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("assignment.delete", "assignment", p.id);
    revalidatePath("/faculty/assignments");
    return okay();
  });
}

/** Grades a submission with rubric scores; applies the late penalty from the resubmission rule server-side. */
export async function gradeSubmission(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, rubric_scores: z.record(z.string(), z.coerce.number().min(0)), feedback: z.string().max(5000).default(""), marks_override: z.coerce.number().min(0).nullable().default(null), notify: z.boolean().default(true) }).parse(input);
    const user = await requireFaculty();
    const supabase = await createClient();
    const { data: sub } = await supabase.from("submissions").select("*, assignment:assignments(id, title, subject_id, due_at, max_marks, rubric, resubmission_rule)").eq("id", p.id).maybeSingle();
    if (!sub?.assignment) return fail("Submission not found");
    await assertSubject(sub.assignment.subject_id);
    const rubric = (sub.assignment.rubric as { criterion: string; max: number }[]) ?? [];
    for (const r of rubric) if ((p.rubric_scores[r.criterion] ?? 0) > r.max) return fail(`${r.criterion}: max ${r.max}`);
    const raw = p.marks_override ?? (rubric.length ? rubric.reduce((s, r) => s + (p.rubric_scores[r.criterion] ?? 0), 0) : 0);
    const rule = (sub.assignment.resubmission_rule as { late_penalty_percent?: number }) ?? {};
    const late = !!sub.assignment.due_at && new Date(sub.submitted_at) > new Date(sub.assignment.due_at);
    const penalty = late ? Number(rule.late_penalty_percent ?? 0) : 0;
    const marks = Math.max(0, Math.min(Number(sub.assignment.max_marks), Math.round(raw * (1 - penalty / 100) * 100) / 100));
    const { error } = await supabase.from("submissions").update({ rubric_scores: p.rubric_scores, feedback: p.feedback || null, marks, graded_by: user.id, graded_at: new Date().toISOString() }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("assignment.grade", "submission", p.id, { assignment_id: sub.assignment.id, marks, raw, late, penalty });
    if (p.notify) await notifyUser(sub.student_id, { type: "assignment_graded", title: `Graded: ${sub.assignment.title}`, body: `You scored ${marks} / ${sub.assignment.max_marks}${late ? ` (late penalty ${penalty}%)` : ""}.`, link: `/student/assignments/${sub.assignment.id}`, channels: ["dashboard", "email"] });
    revalidatePath(`/faculty/assignments/${sub.assignment.id}/submissions`);
    return okay({ marks, late, penalty });
  });
}

/** Pulls (or mocks) the Turnitin similarity report for a submission. */
export async function refreshTurnitin(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireFaculty();
    const supabase = await createClient();
    const { data: sub } = await supabase.from("submissions").select("id, assignment:assignments(id, subject_id, turnitin_enabled)").eq("id", p.id).maybeSingle();
    if (!sub?.assignment) return fail("Submission not found");
    await assertSubject(sub.assignment.subject_id);
    if (!sub.assignment.turnitin_enabled) return fail("Turnitin is disabled for this assignment");
    const r = await turnitinReport(p.id);
    const { error } = await supabase.from("submissions").update({ similarity_score: r.similarityScore, similarity_report_url: r.reportUrl }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("turnitin.refresh", "submission", p.id, { score: r.similarityScore });
    revalidatePath(`/faculty/assignments/${sub.assignment.id}/submissions`);
    return okay({ score: r.similarityScore, url: r.reportUrl });
  });
}
