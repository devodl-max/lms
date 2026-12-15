"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Gavel, ShieldCheck, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Dialog, DialogContent, Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { cn, fmtDateTime } from "@/lib/utils";
import { moderateEvaluation, rejectReEvaluation } from "./actions";

export type EvalRow = { id: string; status: string; total: number | null; moderated_total: number | null; marks: Record<string, number>; request: Record<string, unknown> | null; updated_at: string; evaluator: string; script: string; auto_score: number | null; submitted_at: string | null; subject_id: string; subject: string; exam_date: string; max_marks: number };
export type TurnitinRow = { id: string; score: number; url: string | null; student: string; assignment: string; assignment_id: string; subject: string; submitted_at: string };

const simTone = (s: number) => s >= 40 ? "bg-destructive/10 text-destructive" : s >= 25 ? "bg-gold/25 text-ink" : "bg-green/10 text-green";

export function EvaluationQueue({ rows, turnitin, subjects, initialTab }: { rows: EvalRow[]; turnitin: TurnitinRow[]; subjects: { id: string; code: string }[]; initialTab: string }) {
  const [subject, setSubject] = React.useState(""); const [status, setStatus] = React.useState(""); const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState<EvalRow | null>(null);
  const list = rows.filter((r) => (!subject || r.subject_id === subject) && (!status || r.status === status) && (!q || `${r.script} ${r.evaluator}`.toLowerCase().includes(q.toLowerCase())));
  const tn = turnitin.filter((t) => (!subject || subjects.find((s) => s.code === t.subject)?.id === subject) && (!q || `${t.student} ${t.assignment}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <Tabs defaultValue={["queue", "reeval", "turnitin"].includes(initialTab) ? initialTab : "queue"}>
      <div className="flex flex-wrap items-end gap-2">
        <TabsList><TabsTrigger value="queue"><Gavel /> Moderation queue</TabsTrigger><TabsTrigger value="reeval"><RotateCcw /> Re-evaluation ({rows.filter((r) => r.status === "re_evaluation").length})</TabsTrigger><TabsTrigger value="turnitin"><ShieldCheck /> Turnitin reports</TabsTrigger></TabsList>
        <Select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" className="w-auto"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="w-auto"><option value="">All statuses</option>{["assigned", "in_progress", "submitted", "moderated", "re_evaluation"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search script / evaluator / student" aria-label="Search" className="w-auto" />
      </div>
      <TabsContent value="queue">{list.length === 0 ? <EmptyState icon={Gavel} title="Queue is empty" description="Evaluator submissions for your subjects appear here for moderation." /> : <EvalTable rows={list} onOpen={setActive} />}</TabsContent>
      <TabsContent value="reeval">{list.filter((r) => r.status === "re_evaluation").length === 0 ? <EmptyState icon={RotateCcw} title="No re-evaluation requests" /> : <EvalTable rows={list.filter((r) => r.status === "re_evaluation")} onOpen={setActive} />}</TabsContent>
      <TabsContent value="turnitin">
        {tn.length === 0 ? <EmptyState icon={ShieldCheck} title="No similarity reports yet" description="Reports are generated when students submit assignments with Turnitin enabled." /> : (
          <Table>
            <THead><TR><TH>Student</TH><TH>Assignment</TH><TH>Subject</TH><TH>Submitted</TH><TH>Similarity</TH><TH></TH></TR></THead>
            <TBody>{tn.map((t) => <TR key={t.id}><TD>{t.student}</TD><TD><Link href={`/faculty/assignments/${t.assignment_id}/submissions`} className="text-primary hover:underline">{t.assignment}</Link></TD><TD className="text-xs text-muted-foreground">{t.subject}</TD><TD className="text-xs">{fmtDateTime(t.submitted_at)}</TD><TD><span className={cn("inline-flex h-8 min-w-12 items-center justify-center rounded-full px-2 text-xs font-bold", simTone(t.score))}>{Math.round(t.score)}%</span></TD><TD>{t.url ? <Button asChild size="sm" variant="outline"><Link href={t.url} target="_blank">View report</Link></Button> : null}</TD></TR>)}</TBody>
          </Table>
        )}
      </TabsContent>
      <ModerateDialog row={active} onClose={() => setActive(null)} />
    </Tabs>
  );
}

function EvalTable({ rows, onOpen }: { rows: EvalRow[]; onOpen: (r: EvalRow) => void }) {
  return (
    <Table>
      <THead><TR><TH>Script</TH><TH>Subject</TH><TH>Exam</TH><TH>Evaluator</TH><TH>Auto</TH><TH>Evaluated</TH><TH>Moderated</TH><TH>Status</TH><TH></TH></TR></THead>
      <TBody>{rows.map((r) => (
        <TR key={r.id}>
          <TD className="font-mono text-xs">{r.script}</TD>
          <TD className="text-xs">{r.subject}</TD>
          <TD className="text-xs text-muted-foreground">{fmtDateTime(r.exam_date)}</TD>
          <TD>{r.evaluator}</TD>
          <TD>{r.auto_score ?? "—"}</TD>
          <TD>{r.total ?? "—"} / {r.max_marks}</TD>
          <TD>{r.moderated_total ?? "—"}</TD>
          <TD><StatusBadge status={r.status} /></TD>
          <TD>{["submitted", "re_evaluation", "moderated"].includes(r.status) ? <Button size="sm" variant={r.status === "moderated" ? "outline" : "default"} onClick={() => onOpen(r)}><Gavel /> {r.status === "re_evaluation" ? "Resolve" : r.status === "moderated" ? "Review" : "Moderate"}</Button> : <span className="text-xs text-muted-foreground">with evaluator</span>}</TD>
        </TR>
      ))}</TBody>
    </Table>
  );
}

function ModerateDialog({ row, onClose }: { row: EvalRow | null; onClose: () => void }) {
  const [pending, start] = React.useTransition();
  const [marks, setMarks] = React.useState<Record<string, number>>({});
  const [total, setTotal] = React.useState(""); const [note, setNote] = React.useState("");
  React.useEffect(() => { setMarks(row?.marks ?? {}); setTotal(String(row?.moderated_total ?? row?.total ?? "")); setNote(""); }, [row]);
  const perQ = Object.entries(marks);
  const sum = perQ.reduce((s, [, v]) => s + (Number(v) || 0), 0);
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={`Moderate script ${row?.script ?? ""}`} description={`${row?.subject ?? ""} · evaluator ${row?.evaluator ?? ""} · evaluated total ${row?.total ?? "—"} / ${row?.max_marks ?? ""}`}>
        {row?.request ? <div className="rounded-lg border border-gold/60 bg-gold/10 p-3 text-sm"><div className="mb-1 font-semibold">Re-evaluation request</div><div className="text-muted-foreground">{String(row.request.reason ?? row.request.note ?? JSON.stringify(row.request))}</div></div> : null}
        {perQ.length ? (
          <div>
            <div className="mb-1 text-sm font-semibold">Per-question marks (adjustable)</div>
            <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">{perQ.map(([qid, v]) => <div key={qid} className="flex items-center gap-2 text-sm"><span className="w-24 truncate font-mono text-xs text-muted-foreground">{qid.slice(0, 8)}</span><Input type="number" min={0} step={0.5} value={v} aria-label={`Marks ${qid}`} onChange={(e) => { const m = { ...marks, [qid]: Number(e.target.value) }; setMarks(m); setTotal(String(Object.values(m).reduce((s, x) => s + (Number(x) || 0), 0) + (row?.auto_score ?? 0))); }} /></div>)}</div>
            <div className="mt-1 text-xs text-muted-foreground">Subjective sum {sum}{row?.auto_score != null ? ` + objective ${row.auto_score}` : ""}</div>
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`Moderated total (max ${row?.max_marks ?? ""})`} required><Input type="number" min={0} max={row?.max_marks} step={0.5} value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
          <Field label="Moderation note" hint="Shared with the student for re-evaluations."><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {row?.status === "re_evaluation" ? <Button variant="outline" loading={pending} disabled={note.length < 3} onClick={() => start(async () => { const r = await rejectReEvaluation({ id: row.id, note }); if (r.ok) { toast.success("Request closed, marks unchanged"); onClose(); } else toast.error(r.error); })}>Keep marks & close</Button> : null}
          <Button loading={pending} disabled={total === ""} onClick={() => start(async () => { const r = await moderateEvaluation({ id: row!.id, moderated_total: Number(total), marks: perQ.length ? marks : undefined, note }); if (r.ok) { toast.success("Moderated"); onClose(); } else toast.error(r.error); })}><Gavel /> Save moderation</Button>
        </div>
        {row?.status === "moderated" ? <Badge variant="success" className="self-start">Already moderated — saving updates the moderated total</Badge> : null}
      </DialogContent>
    </Dialog>
  );
}
