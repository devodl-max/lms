"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, ChevronDown, ExternalLink, Flag, Lightbulb, Lock, Save, Send, XCircle } from "lucide-react";
import { cn, fmtDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/primitives";
import { TYPE_LABEL, flagLabel, flagTime, sanitizeAnswerHtml, type QuestionType } from "@/lib/exam/types";
import { fmtDuration } from "@/lib/exam/time";
import { saveEvaluation } from "./actions";

export type ScriptQuestion = {
  id: string;
  type: QuestionType;
  marks: number;
  text: string;
  objective: boolean;
  givenLabel: string | null;
  givenHtml: string | null;
  matchRows?: { left: string; given: string; correct: string }[];
  fileUrl: string | null;
  correctLabel: string | null;
  autoScore: number | null;
  rubric: string | null;
  keywords: string | null;
  model: string | null;
};
type FlagRow = { type: string; severity: string; at: string | null; t: number | null; note: string | null };

export function MarksForm({ evaluationId, status, readOnly, questions, initialMarks, autoScore, maxMarks, paperTitle, flags, startedAt, moderatedTotal }: { evaluationId: string; status: string; readOnly: boolean; questions: ScriptQuestion[]; initialMarks: Record<string, number>; autoScore: number; maxMarks: number; paperTitle: string | null; flags: FlagRow[]; startedAt: string | null; moderatedTotal: number | null }) {
  const router = useRouter();
  const [marks, setMarks] = React.useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initialMarks).map(([k, v]) => [k, String(v)])));
  const [pending, start] = React.useTransition();
  const [confirm, setConfirm] = React.useState(false);
  const [flagsOpen, setFlagsOpen] = React.useState(false);

  const subjective = questions.filter((q) => !q.objective);
  const manual = subjective.reduce((s, q) => s + (Number(marks[q.id]) || 0), 0);
  const entered = subjective.filter((q) => marks[q.id] !== undefined && marks[q.id] !== "").length;
  const total = Math.round((autoScore + manual) * 100) / 100;
  const objectiveMax = questions.filter((q) => q.objective).reduce((s, q) => s + q.marks, 0);
  const subjectiveMax = subjective.reduce((s, q) => s + q.marks, 0);
  const high = flags.filter((f) => f.severity === "high").length;

  function payload() {
    const out: Record<string, number> = {};
    for (const q of subjective) {
      const v = marks[q.id];
      if (v !== undefined && v !== "") out[q.id] = Math.min(q.marks, Math.max(0, Number(v) || 0));
    }
    return out;
  }
  function save(submit: boolean) {
    start(async () => {
      const r = await saveEvaluation({ evaluationId, marks: payload(), submit });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(submit ? `Submitted for moderation · total ${r.total}/${maxMarks}` : "Draft saved");
      setConfirm(false);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-3">
        {paperTitle ? <div className="text-sm text-muted-foreground">Paper: <span className="font-medium text-foreground">{paperTitle}</span> · {questions.length} questions</div> : null}
        {questions.map((q, i) => {
          const m = marks[q.id] ?? "";
          const over = Number(m) > q.marks;
          return (
            <div key={q.id} id={`q-${i + 1}`} className={cn("ssu-card p-4 md:p-5", q.objective ? "bg-muted/30" : "")}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-bold text-white">{i + 1}</span>
                  <div className="text-xs text-muted-foreground">{TYPE_LABEL[q.type]} · max {q.marks}</div>
                </div>
                {q.objective ? (
                  <Badge variant={q.autoScore && q.autoScore >= q.marks ? "success" : q.autoScore ? "gold" : "destructive"}>
                    {q.autoScore && q.autoScore >= q.marks ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />} auto-scored {q.autoScore ?? 0}/{q.marks}
                  </Badge>
                ) : (
                  <div className="flex items-center gap-2">
                    <label htmlFor={`m-${q.id}`} className="text-xs font-medium">Marks</label>
                    <Input id={`m-${q.id}`} type="number" min={0} max={q.marks} step={0.5} value={m} disabled={readOnly} onChange={(e) => setMarks((s) => ({ ...s, [q.id]: e.target.value }))} className={cn("h-9 w-24 text-right font-semibold", over ? "border-destructive text-destructive" : "")} aria-label={`Marks for question ${i + 1} out of ${q.marks}`} />
                    <span className="text-sm text-muted-foreground">/ {q.marks}</span>
                  </div>
                )}
              </div>
              <p className="mb-3 whitespace-pre-wrap text-sm leading-relaxed">{q.text}</p>
              <div className="rounded-xl border bg-card p-3">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Student&apos;s answer</div>
                {q.matchRows ? (
                  <table className="w-full text-sm">
                    <tbody>
                      {q.matchRows.map((r) => (
                        <tr key={r.left} className="border-t first:border-0">
                          <td className="py-1.5 pr-2 font-medium">{r.left}</td>
                          <td className="py-1.5 pr-2">{r.given || <span className="text-muted-foreground">—</span>}</td>
                          <td className="py-1.5 text-right">{r.given === r.correct ? <CheckCircle2 className="inline h-4 w-4 text-green" /> : <span className="text-xs text-muted-foreground">correct: {r.correct}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : q.givenHtml ? (
                  <div className="prose prose-sm max-w-none text-sm [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5" dangerouslySetInnerHTML={{ __html: sanitizeAnswerHtml(q.givenHtml) }} />
                ) : q.fileUrl ? (
                  <a href={q.fileUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"><ExternalLink className="h-4 w-4" /> {q.givenLabel}</a>
                ) : q.givenLabel ? (
                  <p className="whitespace-pre-wrap text-sm">{q.givenLabel}</p>
                ) : (
                  <p className="text-sm italic text-muted-foreground">Not answered</p>
                )}
              </div>
              {q.objective && q.correctLabel ? <div className="mt-2 text-xs text-muted-foreground">Correct answer: <span className="font-medium text-foreground">{q.correctLabel}</span></div> : null}
              {!q.objective && (q.rubric || q.keywords || q.model) ? (
                <div className="mt-2 flex items-start gap-2 rounded-lg border border-gold/40 bg-gold/10 p-2.5 text-xs">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <div>
                    {q.rubric ? <div><span className="font-semibold">Rubric:</span> {q.rubric}</div> : null}
                    {q.keywords ? <div><span className="font-semibold">Expected keywords:</span> {q.keywords}</div> : null}
                    {q.model ? <div><span className="font-semibold">Model answer:</span> {q.model}</div> : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <div className="ssu-card p-4">
          <div className="mb-2 flex items-center justify-between"><div className="text-sm font-semibold">Running total</div><StatusBadge status={status} /></div>
          <div className="font-display text-4xl font-bold text-maroon">{total}<span className="text-lg text-muted-foreground"> / {maxMarks}</span></div>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Objective (auto)</dt><dd className="font-medium">{autoScore} / {objectiveMax}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Subjective (you)</dt><dd className="font-medium">{Math.round(manual * 100) / 100} / {subjectiveMax}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Entered</dt><dd className="font-medium">{entered} / {subjective.length}</dd></div>
            {moderatedTotal !== null ? <div className="flex justify-between border-t pt-1"><dt className="text-muted-foreground">Moderated total</dt><dd className="font-semibold">{moderatedTotal}</dd></div> : null}
          </dl>
          {readOnly ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-muted p-2 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" /> This script is {status.replace("_", " ")}; marks are read-only.</div>
          ) : (
            <div className="mt-4 grid gap-2">
              <Button variant="outline" onClick={() => save(false)} loading={pending}><Save /> Save draft</Button>
              <Button variant="success" onClick={() => setConfirm(true)} disabled={pending || entered < subjective.length}><Send /> Submit for moderation</Button>
              {entered < subjective.length ? <p className="text-center text-[11px] text-muted-foreground">Enter marks for every subjective question to submit.</p> : null}
            </div>
          )}
        </div>
        <div className="ssu-card p-4">
          <button type="button" onClick={() => setFlagsOpen((o) => !o)} className="flex w-full items-center justify-between text-sm font-semibold" aria-expanded={flagsOpen}>
            <span className="flex items-center gap-2"><Flag className="h-4 w-4 text-muted-foreground" /> Proctoring flags <Badge variant={high ? "destructive" : flags.length ? "gold" : "muted"}>{flags.length}</Badge></span>
            <ChevronDown className={cn("h-4 w-4 transition-transform", flagsOpen && "rotate-180")} />
          </button>
          {flagsOpen ? (
            flags.length ? (
              <ul className="mt-3 space-y-1.5 text-xs">
                {flags.map((f, i) => {
                  const when = flagTime({ at: f.at ?? undefined, t: f.t ?? undefined }, startedAt);
                  return (
                    <li key={i} className="flex items-start gap-2 rounded-lg bg-muted/50 p-2">
                      <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", f.severity === "high" ? "bg-destructive" : f.severity === "medium" ? "bg-gold" : "bg-muted-foreground")} />
                      <div><div className="font-medium">{flagLabel(f.type)}</div><div className="text-muted-foreground">{when ? fmtDateTime(when) : f.t !== null ? `+${fmtDuration(f.t)}` : ""}{f.note ? ` · ${f.note}` : ""}</div></div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">No flags were raised during this attempt.</p>
            )
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">Flags do not affect your marking; they are reviewed by the proctor and examination cell.</p>
          )}
        </div>
        <div className="ssu-card p-3 text-xs text-muted-foreground">Scripts are anonymised: you only see the attempt code. Marks go to faculty moderation before results are computed.</div>
      </aside>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title="Submit for moderation?" description="You will not be able to change marks after submitting.">
          <div className="rounded-xl bg-muted p-4 text-center"><div className="font-display text-3xl font-bold text-maroon">{total} / {maxMarks}</div><div className="text-xs text-muted-foreground">{autoScore} objective + {Math.round(manual * 100) / 100} subjective</div></div>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Review again</Button></DialogClose>
            <Button variant="success" loading={pending} onClick={() => save(true)}><Send /> Submit</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
