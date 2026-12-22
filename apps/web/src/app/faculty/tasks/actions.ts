"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fail, mySubjectIds, okay, requireFaculty, type ActionResult } from "@/lib/faculty/guard";

const uuid = z.string().uuid();
const refresh = () => { revalidatePath("/faculty/tasks"); revalidatePath("/faculty"); };
const dueSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null);

export async function createTask(input: unknown): Promise<ActionResult> {
  const p = z.object({ title: z.string().trim().min(3, "Give the task a title").max(160), details: z.string().trim().max(1000).default(""), category: z.string().max(30).default("teaching"), subject_id: uuid.nullable().default(null), priority: z.enum(["low", "normal", "high"]).default("normal"), due: dueSchema }).safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form");
  const user = await requireFaculty();
  const d = p.data;
  if (d.subject_id && !(await mySubjectIds()).includes(d.subject_id)) return fail("You are not assigned to this subject");
  const { error } = await createAdminClient().from("staff_tasks").insert({ assignee_id: user.id, created_by: user.id, title: d.title, details: d.details || null, category: d.category, subject_id: d.subject_id, priority: d.priority, due_at: d.due ? `${d.due}T18:00:00+05:30` : null, source: "manual" });
  if (error) return fail(error.message);
  await logActivity("task.create", "staff_task");
  refresh();
  return okay();
}

/** Move a task between columns, with an optional remark ("On hold: waiting for the video team"). */
export async function setTaskStatus(input: unknown): Promise<ActionResult> {
  const p = z.object({ id: uuid, status: z.enum(["todo", "in_progress", "on_hold", "done"]), remark: z.string().trim().max(500).optional() }).safeParse(input);
  if (!p.success) return fail("Invalid task");
  const user = await requireFaculty();
  const now = new Date().toISOString();
  const { data, error } = await createAdminClient().from("staff_tasks")
    .update({ status: p.data.status, updated_at: now, completed_at: p.data.status === "done" ? now : null, ...(p.data.remark !== undefined ? { remark: p.data.remark || null } : {}) })
    .eq("id", p.data.id).eq("assignee_id", user.id).select("id").maybeSingle();
  if (error || !data) return fail(error?.message ?? "Task not found");
  await logActivity("task.status", "staff_task", p.data.id, { status: p.data.status });
  refresh();
  return okay();
}

/** Only tasks the teacher wrote can be deleted; assigned and default ones are completed or put on hold. */
export async function deleteTask(input: unknown): Promise<ActionResult> {
  const p = z.object({ id: uuid }).safeParse(input);
  if (!p.success) return fail("Invalid task");
  const user = await requireFaculty();
  const { data } = await createAdminClient().from("staff_tasks").delete().eq("id", p.data.id).eq("assignee_id", user.id).eq("source", "manual").select("id").maybeSingle();
  if (!data) return fail("Only tasks you created can be deleted");
  refresh();
  return okay();
}
