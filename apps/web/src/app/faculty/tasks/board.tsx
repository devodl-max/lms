"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Play, Pause, Check, RotateCcw, Trash2, ExternalLink, MessageSquareText, CalendarClock, ListTodo, Loader, PauseCircle, PartyPopper, UserCheck, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { createTask, deleteTask, setTaskStatus } from "./actions";

export type BoardTask = { id: string; title: string; details: string | null; category: string; categoryLabel: string; subject: string | null; priority: string; status: "todo" | "in_progress" | "on_hold" | "done"; source: string; link: string | null; remark: string | null; due: string | null; overdue: boolean; by: string | null };
const COLS = [
  { key: "todo", label: "To do", icon: ListTodo, tone: "var(--viz-1)" },
  { key: "in_progress", label: "In progress", icon: Loader, tone: "var(--viz-2)" },
  { key: "on_hold", label: "On hold", icon: PauseCircle, tone: "var(--viz-3)" },
  { key: "done", label: "Done", icon: PartyPopper, tone: "var(--viz-4)" },
] as const;

export function TaskBoard({ tasks, subjects }: { tasks: BoardTask[]; subjects: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [filter, setFilter] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [remarkFor, setRemarkFor] = React.useState<{ task: BoardTask; status: BoardTask["status"] } | null>(null);
  const [remark, setRemark] = React.useState("");
  const [f, setF] = React.useState({ title: "", details: "", category: "teaching", subject_id: "", priority: "normal", due: "" });
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string, after?: () => void) => start(async () => { const r = await fn(); if (r.ok) { toast.success(msg); after?.(); router.refresh(); } else toast.error(r.error ?? "Something went wrong"); });
  const move = (t: BoardTask, status: BoardTask["status"]) => run(() => setTaskStatus({ id: t.id, status }), status === "done" ? "Done. Nice work!" : "Task updated");
  const cats = [...new Map(tasks.map((t) => [t.category, t.categoryLabel])).entries()];
  const shown = tasks.filter((t) => !filter || t.category === filter);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-1 flex-wrap gap-1.5" role="group" aria-label="Filter by type">
          {[["", "All"] as [string, string], ...cats].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", filter === k ? "bg-primary text-white" : "bg-card hover:bg-muted")}>{l}</button>)}
        </div>
        <Button onClick={() => setAdding(true)}><Plus /> New task</Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLS.map((c) => {
          const list = shown.filter((t) => t.status === c.key);
          return (
            <section key={c.key} aria-label={c.label} data-testid={`col-${c.key}`} className="rounded-2xl bg-muted/50 p-2.5">
              <h2 className="mb-2 flex items-center gap-2 px-1 font-sans text-sm font-semibold"><c.icon className="h-4 w-4" style={{ color: c.tone }} /> {c.label}<span className="ml-auto rounded-full bg-card px-2 text-xs tabular-nums">{list.length}</span></h2>
              <ul className="max-h-[70vh] space-y-2 overflow-y-auto">
                {list.map((t) => (
                  <li key={t.id} data-testid="task-card" className={cn("rounded-xl border bg-card p-3 text-sm shadow-xs", t.overdue && "border-destructive/50")}>
                    <div className="mb-1 flex flex-wrap items-center gap-1 text-[10px] font-semibold">
                      <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-primary">{t.categoryLabel}</span>
                      {t.subject ? <span className="rounded-full bg-muted px-1.5 py-0.5">{t.subject}</span> : null}
                      {t.priority === "high" ? <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-destructive">Urgent</span> : null}
                      {t.source === "admin" ? <span className="inline-flex items-center gap-0.5 rounded-full bg-gold/20 px-1.5 py-0.5"><UserCheck className="h-3 w-3" /> {t.by ?? "Admin"}</span> : null}
                      {t.source === "recurring" ? <Repeat className="h-3 w-3 text-muted-foreground" aria-label="Recurring" /> : null}
                    </div>
                    <div className="font-medium">{t.title}</div>
                    {t.details ? <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{t.details}</p> : null}
                    {t.remark ? <p className="mt-1 flex gap-1 rounded-lg bg-gold/10 px-2 py-1 text-xs"><MessageSquareText className="mt-0.5 h-3 w-3 shrink-0" /> {t.remark}</p> : null}
                    <div className="mt-2 flex items-center gap-1">
                      {t.due ? <span className={cn("mr-auto inline-flex items-center gap-1 text-[11px]", t.overdue ? "font-semibold text-destructive" : "text-muted-foreground")}><CalendarClock className="h-3 w-3" /> {t.overdue ? "Overdue · " : ""}{t.due}</span> : <span className="mr-auto" />}
                      {t.link ? <Button asChild size="icon-sm" variant="ghost" title="Open"><Link href={t.link} aria-label={`Open ${t.title}`}><ExternalLink /></Link></Button> : null}
                      {t.status !== "done" ? <>
                        {t.status !== "in_progress" ? <Button size="icon-sm" variant="ghost" title="Start" aria-label="Start" disabled={pending} onClick={() => move(t, "in_progress")}><Play /></Button> : null}
                        {t.status !== "on_hold" ? <Button size="icon-sm" variant="ghost" title="Put on hold" aria-label="Put on hold" disabled={pending} onClick={() => { setRemark(t.remark ?? ""); setRemarkFor({ task: t, status: "on_hold" }); }}><Pause /></Button> : null}
                        <Button size="icon-sm" variant="success" title="Mark complete" aria-label="Mark complete" disabled={pending} onClick={() => { setRemark(t.remark ?? ""); setRemarkFor({ task: t, status: "done" }); }}><Check /></Button>
                      </> : <Button size="icon-sm" variant="ghost" title="Reopen" aria-label="Reopen" disabled={pending} onClick={() => move(t, "todo")}><RotateCcw /></Button>}
                      {t.source === "manual" ? <Button size="icon-sm" variant="ghost" title="Delete" aria-label="Delete" disabled={pending} onClick={() => { if (confirm("Delete this task?")) run(() => deleteTask({ id: t.id }), "Task deleted"); }}><Trash2 /></Button> : null}
                    </div>
                  </li>
                ))}
                {!list.length ? <li className="rounded-xl border border-dashed py-6 text-center text-xs text-muted-foreground">Nothing here</li> : null}
              </ul>
            </section>
          );
        })}
      </div>

      <Dialog open={!!remarkFor} onOpenChange={(o) => !o && setRemarkFor(null)}>
        <DialogContent title={remarkFor?.status === "done" ? "Mark complete" : "Put on hold"} description={remarkFor?.task.title}>
          <Field label="Remark" hint={remarkFor?.status === "done" ? "Optional" : "What are you waiting for?"}><Textarea rows={3} maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} /></Field>
          <Button loading={pending} onClick={() => remarkFor && run(() => setTaskStatus({ id: remarkFor.task.id, status: remarkFor.status, remark }), remarkFor.status === "done" ? "Done. Nice work!" : "On hold", () => setRemarkFor(null))}>Save</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="New task" description="Only you (and the admin) can see it.">
          <Field label="Task" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Record lecture for Unit 3" /></Field>
          <Field label="Notes"><Textarea rows={2} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Subject"><Select value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value })}><option value="">General</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
            <Field label="Due date"><Input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field>
            <Field label="Type"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="teaching">Teaching</option><option value="content">Lectures & ELM</option><option value="quiz">Quizzes</option><option value="exam">Question paper</option><option value="other">Other</option></Select></Field>
            <Field label="Priority"><Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">Urgent</option></Select></Field>
          </div>
          <Button loading={pending} disabled={f.title.trim().length < 3} onClick={() => run(() => createTask({ ...f, subject_id: f.subject_id || null, due: f.due || null }), "Task added", () => { setAdding(false); setF({ title: "", details: "", category: "teaching", subject_id: "", priority: "normal", due: "" }); })}><Plus /> Add task</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
