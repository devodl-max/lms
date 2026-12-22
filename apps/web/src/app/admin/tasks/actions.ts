"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { notifyUsers as notify } from "@/lib/notify";
import { fmtDate } from "@/lib/utils";
import { adminCtx, audit, fail, formObject, ok, type ActionResult } from "../_components/p2-lib";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal(""));

export async function assignTask(fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const p = z.object({ title: z.string().min(3, "Give the task a title").max(160), details: z.string().max(1000).optional(), category: z.string().max(30).default("teaching"), priority: z.enum(["low", "normal", "high"]).default("normal"), due: date }).safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form");
  const to = z.array(uuid).safeParse(fd.getAll("assignees").filter(Boolean));
  if (!to.success || !to.data.length) return fail("Choose at least one teacher");
  const { data: people } = await admin.from("profiles").select("id").in("id", to.data).contains("roles", ["faculty"]);
  const ids = (people ?? []).map((x) => x.id);
  if (!ids.length) return fail("Choose at least one teacher");
  const due = p.data.due ? `${p.data.due}T18:00:00+05:30` : null;
  const { error } = await admin.from("staff_tasks").insert(ids.map((id) => ({ assignee_id: id, created_by: user.id, title: p.data.title, details: p.data.details || null, category: p.data.category, priority: p.data.priority, due_at: due, source: "admin" })));
  if (error) return fail(error.message);
  await notify(ids, { templateKey: "task_assigned", vars: { title: p.data.title, by: user.full_name, due: due ? ` (due ${fmtDate(due)})` : "", details: p.data.details ?? "" }, link: "/faculty/tasks" });
  await audit("admin.task.assign", "staff_task", undefined, { count: ids.length, title: p.data.title });
  revalidatePath("/admin/tasks");
  return ok(`Task given to ${ids.length} teacher${ids.length > 1 ? "s" : ""}`);
}

/** Default (once per subject) and recurring tasks that appear on every teacher's board by themselves. */
export async function saveTemplate(id: string | null, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const p = z.object({ title: z.string().min(3).max(160), details: z.string().max(1000).optional(), category: z.string().max(30), recurrence: z.enum(["once", "weekly", "monthly"]), due_in_days: z.coerce.number().int().min(0).max(180) }).safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form");
  const row = { ...p.data, details: p.data.details || null, per_subject: fd.get("per_subject") === "on" };
  const { error } = id ? await admin.from("task_templates").update(row).eq("id", uuid.parse(id)) : await admin.from("task_templates").insert({ ...row, created_by: user.id });
  if (error) return fail(error.message);
  await audit("admin.task_template.save", "task_template", id ?? undefined, { title: row.title });
  revalidatePath("/admin/tasks");
  return ok("Saved. It appears when teachers open their board.");
}
export async function toggleTemplate(id: string, active: boolean): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { error } = await admin.from("task_templates").update({ active }).eq("id", uuid.parse(id));
  if (error) return fail(error.message);
  revalidatePath("/admin/tasks");
  return ok(active ? "Switched on" : "Switched off");
}
