"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ShieldCheck, RefreshCw, Pencil, FileText, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, Checkbox } from "@/components/ui/primitives";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { cn, fmtDateTime } from "@/lib/utils";
import { gradeSubmission, refreshTurnitin } from "../../actions";

export type SubmissionRow = { id: string; student_id: string; student: string; email: string; file_ref: string | null; text_answer: string | null; submitted_at: string; attempt_no: number; late: boolean; similarity_score: number | null; similarity_report_url: string | null; marks: number | null; rubric_scores: Record<string, number>; feedback: string | null; graded_at: string | null };
type Assignment = { id: string; max_marks: number; rubric: { criterion: string; max: number }[]; late_penalty: number; turnitin_enabled: boolean };

export const simTone = (s: number | null) => s == null ? "bg-muted text-muted-foreground" : s >= 40 ? "bg-destructive/10 text-destructive" : s >= 25 ? "bg-gold/25 text-ink" : "bg-green/10 text-green";

export function SubmissionsTable({ rows, assignment }: { rows: SubmissionRow[]; assignment: Assignment }) {
  const [q, setQ] = React.useState(""); const [status, setStatus] = React.useState("");
  const [grading, setGrading] = React.useState<SubmissionRow | null>(null);
  const [pending, start] = React.useTransition();
  const list = rows.filter((r) => (!q || `${r.student} ${r.email}`.toLowerCase().includes(q.toLowerCase())) && (!status || (status === "graded" ? r.marks != null : status === "pending" ? r.marks == null : status === "late" ? r.late : status === "flagged" ? (r.similarity_score ?? 0) >= 25 : true)));
  return (
    <div className="space-y-3">
      <div className="ssu-card flex flex-wrap items-end gap-2 p-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student" aria-label="Search" className="w-auto" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="w-auto"><option value="">All</option><option value="pending">Awaiting grading</option><option value="graded">Graded</option><option value="late">Late</option><option value="flagged">Similarity ≥ 25%</option></Select>
        <span className="ml-auto text-xs text-muted-foreground">{list.length} of {rows.length}</span>
      </div>
      <Table>
        <THead><TR><TH>Student</TH><TH>Attempt</TH><TH>Submitted</TH><TH>Turnitin</TH><TH>Marks</TH><TH>Status</TH><TH className="text-right">Actions</TH></TR></THead>
        <TBody>
          {list.map((r) => (
            <TR key={r.id}>
              <TD><div className="font-medium">{r.student}</div><div className="text-xs text-muted-foreground">{r.email}</div></TD>
              <TD>#{r.attempt_no}</TD>
              <TD className="text-xs">{fmtDateTime(r.submitted_at)}{r.late ? <Badge variant="destructive" className="ml-1">Late</Badge> : null}</TD>
              <TD>
                {assignment.turnitin_enabled ? (
                  <div className="flex items-center gap-1">
                    <span className={cn("inline-flex h-8 min-w-12 items-center justify-center rounded-full px-2 text-xs font-bold", simTone(r.similarity_score))}>{r.similarity_score == null ? "—" : `${Math.round(r.similarity_score)}%`}</span>
                    {r.similarity_report_url ? <Link href={r.similarity_report_url} target="_blank" className="text-xs text-primary hover:underline">View report</Link> : null}
                    <Button size="icon-sm" variant="ghost" aria-label="Refresh Turnitin" loading={pending} onClick={() => start(async () => { const x = await refreshTurnitin({ id: r.id }); x.ok ? toast.success(`Similarity ${x.data!.score}%`) : toast.error(x.error); })}><RefreshCw /></Button>
                  </div>
                ) : <span className="text-xs text-muted-foreground">off</span>}
              </TD>
              <TD>{r.marks != null ? <span className="font-semibold">{r.marks} / {assignment.max_marks}</span> : "—"}</TD>
              <TD>{r.marks != null ? <Badge variant="success">Graded</Badge> : <Badge variant="gold">Pending</Badge>}</TD>
              <TD className="text-right"><Button size="sm" variant={r.marks != null ? "outline" : "default"} onClick={() => setGrading(r)}><Pencil /> {r.marks != null ? "Regrade" : "Grade"}</Button></TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <GradeDrawer row={grading} assignment={assignment} onClose={() => setGrading(null)} />
    </div>
  );
}

function GradeDrawer({ row, assignment, onClose }: { row: SubmissionRow | null; assignment: Assignment; onClose: () => void }) {
  const [pending, start] = React.useTransition();
  const [scores, setScores] = React.useState<Record<string, number>>({});
  const [feedback, setFeedback] = React.useState(""); const [notify, setNotify] = React.useState(true); const [override, setOverride] = React.useState("");
  React.useEffect(() => { setScores(row?.rubric_scores ?? {}); setFeedback(row?.feedback ?? ""); setNotify(true); setOverride(assignment.rubric.length ? "" : row?.marks?.toString() ?? ""); }, [row, assignment.rubric.length]);
  const raw = assignment.rubric.length ? assignment.rubric.reduce((s, r) => s + (Number(scores[r.criterion]) || 0), 0) : Number(override || 0);
  const penalty = row?.late ? assignment.late_penalty : 0;
  const final = Math.max(0, Math.min(assignment.max_marks, Math.round(raw * (1 - penalty / 100) * 100) / 100));
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={`Grade · ${row?.student ?? ""}`} description={`Attempt #${row?.attempt_no ?? 1} · submitted ${row ? fmtDateTime(row.submitted_at) : ""}${row?.late ? ` · LATE (−${assignment.late_penalty}%)` : ""}`}>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <div className="text-sm font-semibold">Submission</div>
            {row?.file_ref ? <a className="flex items-center gap-2 rounded-lg border p-2 text-sm text-primary hover:bg-muted" href={`/api/faculty/export?report=submission_file&id=${row.id}`} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" /> {row.file_ref.split("/").pop()} <ExternalLink className="ml-auto h-3.5 w-3.5" /></a> : null}
            {row?.text_answer ? <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/40 p-3 text-sm">{row.text_answer}</div> : null}
            {!row?.file_ref && !row?.text_answer ? <div className="text-sm text-muted-foreground">No file or text.</div> : null}
            {row?.similarity_score != null ? <div className={cn("flex items-center gap-2 rounded-lg p-2 text-sm", simTone(row.similarity_score))}><ShieldCheck className="h-4 w-4" /> Similarity {Math.round(row.similarity_score)}% {row.similarity_report_url ? <Link href={row.similarity_report_url} target="_blank" className="ml-auto underline">Report</Link> : null}</div> : null}
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold">Rubric</div>
            {assignment.rubric.length === 0 ? <Field label={`Marks (out of ${assignment.max_marks})`}><Input type="number" min={0} max={assignment.max_marks} value={override} onChange={(e) => setOverride(e.target.value)} /></Field> : assignment.rubric.map((r) => (
              <div key={r.criterion} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm">{r.criterion}</span>
                <Input type="number" min={0} max={r.max} step={0.5} className="w-24" aria-label={r.criterion} value={scores[r.criterion] ?? ""} onChange={(e) => setScores({ ...scores, [r.criterion]: Number(e.target.value) })} />
                <span className="w-10 text-xs text-muted-foreground">/ {r.max}</span>
              </div>
            ))}
            <div className="rounded-lg bg-muted p-3 text-sm">
              <div className="flex justify-between"><span>Raw total</span><b>{raw}</b></div>
              {penalty ? <div className="flex justify-between text-destructive"><span>Late penalty {penalty}%</span><b>−{Math.round(raw * penalty) / 100}</b></div> : null}
              <div className="mt-1 flex justify-between border-t pt-1 text-base"><span>Final</span><b>{final} / {assignment.max_marks}</b></div>
            </div>
            <Field label="Feedback"><Textarea rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={notify} onCheckedChange={(v) => setNotify(!!v)} /> Notify student (dashboard + email)</label>
          </div>
        </div>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={pending} onClick={() => start(async () => { const x = await gradeSubmission({ id: row!.id, rubric_scores: scores, feedback, marks_override: assignment.rubric.length ? null : Number(override || 0), notify }); if (x.ok) { toast.success(`Saved ${x.data!.marks} marks`); onClose(); } else toast.error(x.error); })}>Save grade</Button></div>
      </DialogContent>
    </Dialog>
  );
}
