import "server-only";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import type { AssignmentBuilderData } from "./assignment-builder";

export async function loadAssignmentBuilder(assignmentId?: string): Promise<AssignmentBuilderData> {
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const [{ data: chapters }, aRes, subCount] = await Promise.all([
    ids.length ? supabase.from("chapters").select("id, title, order, module:modules!inner(subject_id, title, order)").in("module.subject_id", ids) : Promise.resolve({ data: [] as never[] }),
    assignmentId ? supabase.from("assignments").select("*").eq("id", assignmentId).maybeSingle() : Promise.resolve({ data: null }),
    assignmentId ? supabase.from("submissions").select("id", { count: "exact", head: true }).eq("assignment_id", assignmentId) : Promise.resolve({ count: 0 }),
  ]);
  const a = aRes.data;
  return {
    subjects: subjects.map((s) => ({ id: s.id, code: s.code, name: s.name })),
    chapters: (chapters ?? []).sort((x, y) => (x.module?.order ?? 0) - (y.module?.order ?? 0) || x.order - y.order).map((c) => ({ id: c.id, title: c.title, subject_id: c.module?.subject_id ?? "", module: c.module?.title ?? "" })),
    assignment: a && ids.includes(a.subject_id) ? {
      id: a.id, subject_id: a.subject_id, chapter_id: a.chapter_id, title: a.title, instructions: a.instructions ?? "", rubric: (a.rubric as { criterion: string; max: number }[]) ?? [], due_at: a.due_at,
      resubmission_rule: { allowed: 1, late_days: 3, late_penalty_percent: 10, ...((a.resubmission_rule as Record<string, number>) ?? {}) }, turnitin_enabled: a.turnitin_enabled, peer_review: a.peer_review, group_assignment: a.group_assignment, max_marks: Number(a.max_marks),
    } : null,
    hasSubmissions: (subCount.count ?? 0) > 0,
  };
}
