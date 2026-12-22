import type { Metadata } from "next";
import { KanbanSquare, Plus, Repeat, Pencil, Power } from "lucide-react";
import { PageHeader, EmptyState, Section, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { StackBar } from "@/components/viz";
import { isOverdue, TASK_CATEGORIES } from "@/lib/tasks";
import { cn, fmtDate } from "@/lib/utils";
import type { Tables } from "@/lib/db/types";
import { adminCtx } from "../_components/p2-lib";
import { ActionButton, ActionDialog } from "../_components/p2-client";
import { assignTask, saveTemplate, toggleTemplate } from "./actions";

export const metadata: Metadata = { title: "Faculty tasks" };
export const dynamic = "force-dynamic";
const CATS = ["teaching", "content", "quiz", "exam", "forum", "outcomes", "learners", "other"];

function TemplateFields({ t }: { t?: Tables<"task_templates"> }) {
  return (
    <>
      <Field label="Task" required><Input name="title" required defaultValue={t?.title} /></Field>
      <Field label="Notes"><Textarea name="details" rows={2} defaultValue={t?.details ?? ""} /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Repeats"><Select name="recurrence" defaultValue={t?.recurrence ?? "monthly"}><option value="once">Once</option><option value="weekly">Every week</option><option value="monthly">Every month</option></Select></Field>
        <Field label="Due after (days)"><Input name="due_in_days" type="number" min={0} max={180} defaultValue={t?.due_in_days ?? 7} /></Field>
        <Field label="Type"><Select name="category" defaultValue={t?.category ?? "teaching"}>{CATS.map((c) => <option key={c} value={c}>{TASK_CATEGORIES[c]}</option>)}</Select></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="per_subject" defaultChecked={t?.per_subject ?? true} className="h-4 w-4 accent-[var(--ssu-maroon)]" /> One task for each subject taught</label>
    </>
  );
}

export default async function AdminTasksPage() {
  const { admin } = await adminCtx();
  const [{ data: faculty }, { data: tasks }, { data: templates }] = await Promise.all([
    admin.from("profiles").select("id, full_name").contains("roles", ["faculty"]).eq("is_active", true).order("full_name"),
    admin.from("staff_tasks").select("*").order("created_at", { ascending: false }).limit(3000),
    admin.from("task_templates").select("*").order("created_at"),
  ]);
  const all = tasks ?? [];
  const nm = new Map((faculty ?? []).map((f) => [f.id, f.full_name]));
  const given = all.filter((t) => t.source === "admin").slice(0, 50);
  return (
    <div>
      <PageHeader title="Faculty tasks" subtitle="Give tasks, set the recurring ones, and see how each teacher is doing." icon={KanbanSquare}
        actions={<ActionDialog title="Give a task" trigger={<Button variant="gold"><Plus /> Give a task</Button>} action={assignTask} submitLabel="Assign">
          <Field label="Task" required><Input name="title" required placeholder="e.g. Upload Unit 4 lecture" /></Field>
          <Field label="Notes"><Textarea name="details" rows={2} /></Field>
          <div className="grid gap-3 sm:grid-cols-3"><Field label="Due"><Input type="date" name="due" /></Field><Field label="Priority"><Select name="priority" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">Urgent</option></Select></Field><Field label="Type"><Select name="category" defaultValue="teaching">{CATS.map((c) => <option key={c} value={c}>{TASK_CATEGORIES[c]}</option>)}</Select></Field></div>
          <fieldset><legend className="mb-1 text-sm font-medium">Teachers</legend><div className="grid max-h-44 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">{(faculty ?? []).map((f) => <label key={f.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="assignees" value={f.id} className="h-4 w-4 accent-[var(--ssu-maroon)]" /> {f.full_name}</label>)}</div></fieldset>
        </ActionDialog>} />
      <Section title="Teachers">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(faculty ?? []).map((f) => { const m = all.filter((t) => t.assignee_id === f.id); const n = (s: string) => m.filter((t) => t.status === s).length; const late = m.filter((t) => isOverdue(t)).length; return (
            <div key={f.id} className="ssu-card p-4"><div className="mb-2 flex items-center justify-between gap-2"><span className="truncate font-semibold">{f.full_name}</span>{late ? <Badge variant="destructive">{late} overdue</Badge> : null}</div>{m.length ? <StackBar label={`Tasks of ${f.full_name}`} parts={[{ label: "To do", value: n("todo"), tone: 1 }, { label: "In progress", value: n("in_progress"), tone: 2 }, { label: "On hold", value: n("on_hold"), tone: 3 }, { label: "Done", value: n("done"), tone: 4 }]} /> : <p className="text-xs text-muted-foreground">Board not opened yet</p>}</div>
          ); })}
        </div>
      </Section>
      <Section title="Default and recurring tasks" actions={<ActionDialog title="New default task" trigger={<Button size="sm" variant="outline"><Plus /> Add</Button>} action={saveTemplate.bind(null, null)}><TemplateFields /></ActionDialog>}>
        <ul className="grid gap-2 md:grid-cols-2">{(templates ?? []).map((t) => (
          <li key={t.id} className={cn("ssu-card flex items-center gap-3 p-3", !t.active && "opacity-60")}><Repeat className="h-5 w-5 shrink-0 text-primary" /><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{t.title}</div><div className="text-xs text-muted-foreground">{t.recurrence === "once" ? "Once" : t.recurrence === "weekly" ? "Every week" : "Every month"}{t.per_subject ? ", per subject" : ""} · due in {t.due_in_days} days{t.active ? "" : " · off"}</div></div>
            <ActionDialog title="Edit default task" trigger={<Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.title}`}><Pencil /></Button>} action={saveTemplate.bind(null, t.id)}><TemplateFields t={t} /></ActionDialog>
            <ActionButton size="icon-sm" variant="ghost" aria-label={t.active ? "Switch off" : "Switch on"} icon={Power} action={toggleTemplate.bind(null, t.id, !t.active)} /></li>
        ))}</ul>
      </Section>
      <Section title="Tasks given by admins">
        {!given.length ? <EmptyState icon={KanbanSquare} title="None yet" /> : <Table><THead><TR><TH>Task</TH><TH>Teacher</TH><TH>Due</TH><TH>Status</TH><TH>Remark</TH></TR></THead><TBody>{given.map((t) => <TR key={t.id}><TD className="font-medium">{t.title}</TD><TD>{nm.get(t.assignee_id)}</TD><TD className={cn("text-xs", isOverdue(t) && "font-semibold text-destructive")}>{t.due_at ? fmtDate(t.due_at) : "—"}</TD><TD><StatusBadge status={t.status} /></TD><TD className="max-w-xs truncate text-xs">{t.remark ?? "—"}</TD></TR>)}</TBody></Table>}
      </Section>
    </div>
  );
}
