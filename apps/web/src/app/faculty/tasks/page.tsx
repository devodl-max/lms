import type { Metadata } from "next";
import { KanbanSquare } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { Ring } from "@/components/viz";
import { myDistinctSubjects, requireFaculty } from "@/lib/faculty/guard";
import { createAdminClient } from "@/lib/supabase/server";
import { isOverdue, myTasks, syncTasks, TASK_CATEGORIES } from "@/lib/tasks";
import { fmtDate } from "@/lib/utils";
import { TaskBoard, type BoardTask } from "./board";

export const metadata: Metadata = { title: "My tasks" };
export const dynamic = "force-dynamic";

export default async function FacultyTasksPage() {
  const user = await requireFaculty();
  await syncTasks(user.id);
  const [tasks, subjects] = await Promise.all([myTasks(user.id), myDistinctSubjects()]);
  const code = new Map(subjects.map((s) => [s.id, s.code]));
  const byIds = [...new Set(tasks.filter((t) => t.source === "admin" && t.created_by).map((t) => t.created_by!))];
  const { data: people } = byIds.length ? await createAdminClient().from("profiles").select("id, full_name").in("id", byIds) : { data: [] };
  const by = new Map((people ?? []).map((p) => [p.id, p.full_name]));
  const rows: BoardTask[] = tasks.map((t) => ({ id: t.id, title: t.title, details: t.details, category: t.category, categoryLabel: TASK_CATEGORIES[t.category] ?? "Other", subject: t.subject_id ? code.get(t.subject_id) ?? null : null, priority: t.priority, status: t.status as BoardTask["status"], source: t.source, link: t.link, remark: t.remark, due: t.due_at ? fmtDate(t.due_at, "d MMM") : null, overdue: isOverdue(t), by: t.created_by ? by.get(t.created_by) ?? null : null }));
  const done = rows.filter((r) => r.status === "done").length, late = rows.filter((r) => r.overdue).length;
  return (
    <div>
      <PageHeader title="My tasks" subtitle={late ? `${late} overdue` : "You are on schedule"} icon={KanbanSquare} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Tasks" }]}
        actions={<div className="flex items-center gap-3 rounded-2xl bg-card px-3 py-2 text-foreground"><Ring value={rows.length ? (done / rows.length) * 100 : 0} size={58} stroke={7} tone={4} label={<span className="text-sm">{done}/{rows.length}</span>} /><span className="text-xs text-muted-foreground">done in the<br />last 30 days</span></div>} />
      <TaskBoard tasks={rows} subjects={subjects.map((s) => ({ id: s.id, label: `${s.code} · ${s.name}` }))} />
    </div>
  );
}
