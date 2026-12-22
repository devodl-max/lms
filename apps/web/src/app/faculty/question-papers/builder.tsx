"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Save, Send, Plus, Trash2, Eye, Pencil, CircleDot, AlignLeft, ArrowUp, ArrowDown, AlertTriangle, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { PaperPreview } from "@/components/qp/preview";
import { paperIssues, paperMarks, sectionMarks, type QpPaper, type QpQuestion, type QpSection } from "@/lib/qp-rules";
import { cn } from "@/lib/utils";
import { deleteQuestionPaper, saveQuestionPaper, sendForEvaluation } from "./actions";

type Subject = { id: string; code: string; name: string; program: string; semester: number | null; outcomes: { id: string; code: string; description: string }[] };
const newQ = (type: QpQuestion["type"], marks: number, co: string | null = null): QpQuestion => ({ type, text: "", options: type === "objective" ? ["a", "b", "c", "d"].map((id) => ({ id, text: "" })) : [], correct: [], model_answer: "", marks, co_id: co });
const blank = (subject_id: string): QpPaper => ({ subject_id, title: "", duration_minutes: 180, instructions: "Read every question carefully. Marks are shown against each question.", sections: [
  { title: "Section A", instructions: "", attempt_count: null, questions: [newQ("objective", 1)] },
  { title: "Section B", instructions: "", attempt_count: null, questions: [newQ("subjective", 10)] },
] });

export function QuestionPaperBuilder({ subjects, initial }: { subjects: Subject[]; initial?: QpPaper }) {
  const router = useRouter();
  const [p, setP] = React.useState<QpPaper>(initial ?? blank(subjects[0]?.id ?? ""));
  const [saved, setSaved] = React.useState(!!initial);
  const [preview, setPreview] = React.useState(false);
  const [pending, start] = React.useTransition();
  const subject = subjects.find((s) => s.id === p.subject_id);
  const issues = paperIssues(p);
  const change = (next: QpPaper) => { setSaved(false); setP(next); };
  const sec = (i: number, patch: Partial<QpSection>) => change({ ...p, sections: p.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const q = (i: number, k: number, patch: Partial<QpQuestion>) => sec(i, { questions: p.sections[i].questions.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
  const moveQ = (i: number, k: number, d: number) => { const a = [...p.sections[i].questions]; const t = k + d; if (t < 0 || t >= a.length) return; [a[k], a[t]] = [a[t], a[k]]; sec(i, { questions: a }); };

  React.useEffect(() => {
    if (saved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  const save = (then?: (id: string) => Promise<void>) => start(async () => {
    const r = await saveQuestionPaper(p);
    if (!r.ok) { toast.error(r.error); return; }
    setSaved(true);
    if (then) await then(r.id!);
    else { toast.success("Saved"); if (!p.id) router.replace(`/faculty/question-papers/${r.id}`); else router.refresh(); }
  });
  const send = () => save(async (id) => {
    const r = await sendForEvaluation(id);
    if (r.ok) { toast.success("Sent to the evaluator"); router.push(`/faculty/question-papers/${id}`); router.refresh(); } else { toast.error(r.error); if (!p.id) router.replace(`/faculty/question-papers/${id}`); }
  });
  const startAt = p.sections.map((_, i) => p.sections.slice(0, i).reduce((n, x) => n + x.questions.length, 0));

  return (
    <div>
      <div className="sticky top-14 z-20 -mx-1 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-2.5 shadow-sm backdrop-blur">
        <span className="rounded-xl bg-primary px-3 py-1.5 text-sm font-bold text-white" data-testid="total-marks">{paperMarks(p)} marks</span>
        <span className="text-xs text-muted-foreground">{p.sections.reduce((n, s) => n + s.questions.length, 0)} questions{saved ? "" : " · not saved"}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setPreview(!preview)}>{preview ? <><Pencil /> Edit</> : <><Eye /> Preview</>}</Button>
          <Button size="sm" variant="outline" loading={pending} onClick={() => save()}><Save /> Save</Button>
          <Button size="sm" variant="gold" loading={pending} disabled={issues.length > 0} onClick={send}><Send /> Send for evaluation</Button>
        </div>
      </div>

      {issues.length ? <details className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-3 py-2 text-sm"><summary className="flex cursor-pointer items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-gold" /> {issues.length} thing{issues.length > 1 ? "s" : ""} to finish before sending</summary><ul className="mt-2 list-disc space-y-0.5 pl-6 text-xs">{issues.slice(0, 15).map((x) => <li key={x}>{x}</li>)}</ul></details> : null}

      {preview && subject ? <PaperPreview paper={p} subject={subject} outcomes={subject.outcomes} showKey /> : (
        <div className="space-y-4">
          <div className="ssu-card grid gap-3 p-4 md:grid-cols-4">
            <Field label="Subject" required className="md:col-span-2"><Select value={p.subject_id} disabled={!!p.id} onChange={(e) => change({ ...p, subject_id: e.target.value, sections: p.sections.map((s) => ({ ...s, questions: s.questions.map((x) => ({ ...x, co_id: null })) })) })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
            <Field label="Paper title" required><Input value={p.title} onChange={(e) => change({ ...p, title: e.target.value })} placeholder="Term-end examination" /></Field>
            <Field label="Time (minutes)" required><Input type="number" min={10} max={600} value={p.duration_minutes} onChange={(e) => change({ ...p, duration_minutes: Number(e.target.value) })} /></Field>
            <Field label="General instructions" className="md:col-span-4"><Textarea rows={2} value={p.instructions} onChange={(e) => change({ ...p, instructions: e.target.value })} /></Field>
          </div>
          {subject && !subject.outcomes.length ? <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">This subject has no course outcomes yet. <Link className="font-semibold underline" href={`/faculty/subjects/${subject.id}/outcomes`}>Add COs first</Link>, then tag each question.</p> : null}

          {p.sections.map((s, i) => (
            <section key={i} className="ssu-card p-4" data-testid="qp-section">
              <div className="grid items-end gap-3 md:grid-cols-[1fr_1fr_2fr_auto]">
                <Field label="Section"><Input value={s.title} onChange={(e) => sec(i, { title: e.target.value })} placeholder={`Section ${String.fromCharCode(65 + i)}`} /></Field>
                <Field label="Learners attempt"><Select value={s.attempt_count ?? ""} onChange={(e) => sec(i, { attempt_count: e.target.value ? Number(e.target.value) : null })}><option value="">All questions</option>{Array.from({ length: Math.max(s.questions.length, s.attempt_count ?? 0) }, (_, x) => x + 1).map((x) => <option key={x} value={x}>Any {x}</option>)}</Select></Field>
                <Field label="Section instructions"><Input value={s.instructions} onChange={(e) => sec(i, { instructions: e.target.value })} placeholder="e.g. Answer in about 150 words" /></Field>
                <div className="flex items-center gap-1 pb-1"><span className="whitespace-nowrap text-sm font-semibold">{sectionMarks(s)} marks</span><Button size="icon-sm" variant="ghost" aria-label="Remove section" disabled={p.sections.length < 2} onClick={() => { if (confirm("Remove this section and its questions?")) change({ ...p, sections: p.sections.filter((_, j) => j !== i) }); }}><Trash2 /></Button></div>
              </div>
              <ol className="mt-4 space-y-3">
                {s.questions.map((x, k) => {
                  const no = startAt[i] + k + 1;
                  return (
                    <li key={k} data-testid="qp-question" className="rounded-xl border bg-background/50 p-3">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{no}</span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold">{x.type === "objective" ? <><CircleDot className="h-3.5 w-3.5" /> Objective</> : <><AlignLeft className="h-3.5 w-3.5" /> Subjective</>}</span>
                        <label className="ml-auto flex items-center gap-1 text-xs">Marks <Input type="number" min={0.25} step={0.25} max={100} className="h-8 w-20" value={x.marks} onChange={(e) => q(i, k, { marks: Number(e.target.value) })} /></label>
                        <label className="flex items-center gap-1 text-xs">CO <Select aria-label={`Course outcome for question ${no}`} className={cn("h-8 w-32 py-1", !x.co_id && "border-destructive/60")} value={x.co_id ?? ""} onChange={(e) => q(i, k, { co_id: e.target.value || null })}><option value="">Choose…</option>{subject?.outcomes.map((o) => <option key={o.id} value={o.id} title={o.description}>{o.code}</option>)}</Select></label>
                        <Button size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => moveQ(i, k, -1)}><ArrowUp /></Button><Button size="icon-sm" variant="ghost" aria-label="Move down" onClick={() => moveQ(i, k, 1)}><ArrowDown /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label="Duplicate" onClick={() => sec(i, { questions: [...s.questions.slice(0, k + 1), structuredClone(x), ...s.questions.slice(k + 1)] })}><Copy /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label="Remove question" onClick={() => sec(i, { questions: s.questions.filter((_, j) => j !== k) })}><Trash2 /></Button>
                      </div>
                      <Textarea rows={2} aria-label={`Question ${no}`} value={x.text} onChange={(e) => q(i, k, { text: e.target.value })} placeholder="Write the question…" />
                      {x.type === "objective" ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {x.options.map((o, oi) => (
                            <label key={o.id} className={cn("flex items-center gap-2 rounded-lg border px-2", x.correct.includes(o.id) && "border-green bg-green/5")}>
                              <input type="checkbox" className="h-4 w-4 accent-[var(--ssu-green)]" aria-label={`Option ${o.id} is correct`} checked={x.correct.includes(o.id)} onChange={(e) => q(i, k, { correct: e.target.checked ? [...x.correct, o.id] : x.correct.filter((c) => c !== o.id) })} />
                              <span className="text-xs font-bold uppercase">{o.id}</span>
                              <input aria-label={`Option ${o.id} text`} className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" value={o.text} onChange={(e) => q(i, k, { options: x.options.map((y, j) => (j === oi ? { ...y, text: e.target.value } : y)) })} placeholder="Option" />
                              {x.options.length > 2 ? <button type="button" aria-label={`Remove option ${o.id}`} className="text-muted-foreground" onClick={() => { const left = x.options.filter((_, j) => j !== oi).map((y, j) => ({ ...y, id: "abcdefgh"[j] })); q(i, k, { options: left, correct: [] }); }}>×</button> : null}
                            </label>
                          ))}
                          {x.options.length < 6 ? <Button size="sm" variant="ghost" onClick={() => q(i, k, { options: [...x.options, { id: "abcdefgh"[x.options.length], text: "" }] })}><Plus /> Option</Button> : null}
                        </div>
                      ) : <Textarea rows={2} className="mt-2 min-h-[56px] text-xs" aria-label="Model answer" value={x.model_answer} onChange={(e) => q(i, k, { model_answer: e.target.value })} placeholder="Model answer or marking points (evaluators only)" />}
                    </li>
                  );
                })}
              </ol>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => sec(i, { questions: [...s.questions, newQ("objective", s.questions.at(-1)?.type === "objective" ? s.questions.at(-1)!.marks : 1, s.questions.at(-1)?.co_id)] })}><CircleDot /> Objective question</Button>
                <Button size="sm" variant="outline" onClick={() => sec(i, { questions: [...s.questions, newQ("subjective", s.questions.at(-1)?.type === "subjective" ? s.questions.at(-1)!.marks : 10, s.questions.at(-1)?.co_id)] })}><AlignLeft /> Subjective question</Button>
              </div>
            </section>
          ))}
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" onClick={() => change({ ...p, sections: [...p.sections, { title: `Section ${String.fromCharCode(65 + p.sections.length)}`, instructions: "", attempt_count: null, questions: [] }] })}><Plus /> Section</Button>
            {p.id ? <Button variant="ghost" className="text-destructive" loading={pending} onClick={() => { if (confirm("Delete this paper?")) start(async () => { const r = await deleteQuestionPaper(p.id!); if (r.ok) { setSaved(true); router.push("/faculty/question-papers"); } else toast.error(r.error); }); }}><Trash2 /> Delete paper</Button> : null}
          </div>
        </div>
      )}
    </div>
  );
}
