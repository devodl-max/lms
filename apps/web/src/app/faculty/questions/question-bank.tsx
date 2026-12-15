"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Upload, Download, Search, Library } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, Checkbox } from "@/components/ui/primitives";
import { EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { QUESTION_TYPES, DIFFICULTIES, TYPE_LABEL, type QuestionBody, type QuestionAnswer, type QuestionType } from "@/lib/faculty/questions";
import { downloadText } from "@/lib/faculty/csv";
import { saveQuestion, deleteQuestion, bulkImportQuestions } from "./actions";

export type QBQuestion = { id: string; subject_id: string; chapter_id: string | null; type: string; difficulty: string; body: QuestionBody; answer: QuestionAnswer; marks: number; tags: string[]; created_at: string };
export type QBData = { subjects: { id: string; code: string; name: string }[]; chapters: { id: string; title: string; subject_id: string; module: string }[]; questions: QBQuestion[]; filters: { subject: string; chapter: string; type: string; difficulty: string; q: string } };

const DIFF_TONE: Record<string, "success" | "gold" | "destructive"> = { easy: "success", medium: "gold", hard: "destructive" };

export function QuestionBank({ data }: { data: QBData }) {
  const router = useRouter();
  const [f, setF] = React.useState(data.filters);
  const [dlg, setDlg] = React.useState<{ open: boolean; q?: QBQuestion }>({ open: false });
  const [importOpen, setImportOpen] = React.useState(false);
  const apply = (next = f) => { const p = new URLSearchParams(); Object.entries(next).forEach(([k, v]) => v && p.set(k, v)); router.push(`/faculty/questions?${p}`); };
  const [pending, start] = React.useTransition();

  return (
    <div className="space-y-4">
      <div className="ssu-card flex flex-wrap items-end gap-2 p-3">
        <Field label="Subject" className="min-w-40"><Select value={f.subject} onChange={(e) => { const n = { ...f, subject: e.target.value, chapter: "" }; setF(n); apply(n); }}><option value="">All my subjects</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
        <Field label="Chapter" className="min-w-40"><Select value={f.chapter} onChange={(e) => { const n = { ...f, chapter: e.target.value }; setF(n); apply(n); }}><option value="">All</option>{data.chapters.filter((c) => !f.subject || c.subject_id === f.subject).map((c) => <option key={c.id} value={c.id}>{c.module} › {c.title}</option>)}</Select></Field>
        <Field label="Type"><Select value={f.type} onChange={(e) => { const n = { ...f, type: e.target.value }; setF(n); apply(n); }}><option value="">All</option>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</Select></Field>
        <Field label="Difficulty"><Select value={f.difficulty} onChange={(e) => { const n = { ...f, difficulty: e.target.value }; setF(n); apply(n); }}><option value="">All</option>{DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}</Select></Field>
        <Field label="Search text / tag" className="min-w-48"><form onSubmit={(e) => { e.preventDefault(); apply(); }} className="flex gap-1"><Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="keyword or tag" /><Button type="submit" variant="outline" size="icon" aria-label="Search"><Search /></Button></form></Field>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setImportOpen(true)}><Upload /> Import CSV</Button>
          <Button variant="gold" onClick={() => setDlg({ open: true })} disabled={data.subjects.length === 0}><Plus /> New question</Button>
        </div>
      </div>

      {data.questions.length === 0 ? (
        <EmptyState icon={Library} title="No questions match" description="Create questions one by one or import a CSV using the template." action={<Button variant="gold" onClick={() => setDlg({ open: true })} disabled={data.subjects.length === 0}><Plus /> New question</Button>} />
      ) : (
        <Table>
          <THead><TR><TH>Question</TH><TH>Type</TH><TH>Difficulty</TH><TH>Chapter</TH><TH>Marks</TH><TH>Tags</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {data.questions.map((q) => (
              <TR key={q.id}>
                <TD className="max-w-md"><div className="line-clamp-2">{q.body.text}</div></TD>
                <TD><Badge variant="muted">{TYPE_LABEL[q.type as QuestionType] ?? q.type}</Badge></TD>
                <TD><Badge variant={DIFF_TONE[q.difficulty] ?? "muted"}>{q.difficulty}</Badge></TD>
                <TD className="text-xs text-muted-foreground">{data.chapters.find((c) => c.id === q.chapter_id)?.title ?? "—"}</TD>
                <TD>{q.marks}</TD>
                <TD className="max-w-40"><div className="flex flex-wrap gap-1">{q.tags.slice(0, 3).map((t) => <span key={t} className="rounded-full bg-sand px-2 py-0.5 text-[10px]">{t}</span>)}</div></TD>
                <TD className="text-right"><div className="flex justify-end gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setDlg({ open: true, q })}><Pencil /></Button>
                  <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label="Delete" disabled={pending} onClick={() => { if (confirm("Delete this question?")) start(async () => { const r = await deleteQuestion({ id: q.id }); r.ok ? toast.success("Deleted") : toast.error(r.error); }); }}><Trash2 /></Button>
                </div></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}

      <QuestionDialog state={dlg} onClose={() => setDlg({ open: false })} data={data} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} subjects={data.subjects} defaultSubject={f.subject} />
    </div>
  );
}

/* ---------------- Create / edit ---------------- */
type Form = { subject_id: string; chapter_id: string; type: QuestionType; difficulty: string; marks: number; tags: string; text: string; options: { key: string; text: string }[]; correct: string[]; pairs: { left: string; right: string }[]; accepted: string; model: string; rubric_hint: string };
const blank = (subject: string): Form => ({ subject_id: subject, chapter_id: "", type: "mcq", difficulty: "medium", marks: 1, tags: "", text: "", options: ["a", "b", "c", "d"].map((key) => ({ key, text: "" })), correct: [], pairs: [{ left: "", right: "" }, { left: "", right: "" }], accepted: "", model: "", rubric_hint: "" });

export function QuestionDialog({ state, onClose, data }: { state: { open: boolean; q?: QBQuestion }; onClose: () => void; data: Pick<QBData, "subjects" | "chapters"> }) {
  const [pending, start] = React.useTransition();
  const [f, setF] = React.useState<Form>(blank(data.subjects[0]?.id ?? ""));
  React.useEffect(() => {
    const q = state.q;
    if (!q) { setF(blank(data.subjects[0]?.id ?? "")); return; }
    const opts = q.body.options?.length ? q.body.options : ["a", "b", "c", "d"].map((key) => ({ key, text: "" }));
    setF({ subject_id: q.subject_id, chapter_id: q.chapter_id ?? "", type: q.type as QuestionType, difficulty: q.difficulty, marks: q.marks, tags: q.tags.join(", "), text: q.body.text, options: opts, correct: q.answer.correct ?? [], pairs: q.body.pairs?.length ? q.body.pairs : [{ left: "", right: "" }, { left: "", right: "" }], accepted: q.type === "short" ? (q.answer.correct ?? []).join(" | ") : "", model: q.answer.model ?? "", rubric_hint: q.answer.rubric_hint ?? "" });
  }, [state, data.subjects]);
  const submit = () => start(async () => {
    const payload = { id: state.q?.id, subject_id: f.subject_id, chapter_id: f.chapter_id || null, type: f.type, difficulty: f.difficulty, marks: f.marks, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean), text: f.text,
      options: f.type === "mcq" ? f.options : undefined, correct: f.type === "mcq" ? f.correct : f.type === "true_false" ? [f.correct[0] ?? ""] : f.type === "short" ? f.accepted.split("|").map((s) => s.trim()).filter(Boolean) : undefined,
      pairs: f.type === "match" ? f.pairs : undefined, model: f.model, rubric_hint: f.rubric_hint };
    const r = await saveQuestion(payload);
    if (r.ok) { toast.success("Question saved"); onClose(); } else toast.error(r.error);
  });
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={state.q ? "Edit question" : "New question"}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Subject" required><Select value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value, chapter_id: "" })}>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</Select></Field>
          <Field label="Chapter"><Select value={f.chapter_id} onChange={(e) => setF({ ...f, chapter_id: e.target.value })}><option value="">—</option>{data.chapters.filter((c) => c.subject_id === f.subject_id).map((c) => <option key={c.id} value={c.id}>{c.module} › {c.title}</option>)}</Select></Field>
          <Field label="Type" required><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as QuestionType, correct: [] })}>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</Select></Field>
          <Field label="Difficulty"><Select value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}</Select></Field>
          <Field label="Marks"><Input type="number" min={0} step={0.5} value={f.marks} onChange={(e) => setF({ ...f, marks: Number(e.target.value) })} /></Field>
          <Field label="Tags (comma separated)"><Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="bloom:apply, unit1" /></Field>
        </div>
        <Field label="Question text" required><Textarea rows={3} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>

        {f.type === "mcq" ? (
          <div className="space-y-2">
            <div className="text-sm font-medium">Options <span className="text-xs text-muted-foreground">(tick all correct answers)</span></div>
            {f.options.map((o, i) => (
              <div key={o.key} className="flex items-center gap-2">
                <Checkbox checked={f.correct.includes(o.key)} onCheckedChange={(v) => setF({ ...f, correct: v ? [...f.correct, o.key] : f.correct.filter((k) => k !== o.key) })} aria-label={`Option ${o.key} correct`} />
                <span className="w-5 text-sm font-bold uppercase">{o.key}</span>
                <Input value={o.text} aria-label={`Option ${o.key}`} onChange={(e) => setF({ ...f, options: f.options.map((x, j) => j === i ? { ...x, text: e.target.value } : x) })} />
              </div>
            ))}
            {f.options.length < 6 ? <Button size="sm" variant="ghost" onClick={() => setF({ ...f, options: [...f.options, { key: String.fromCharCode(97 + f.options.length), text: "" }] })}><Plus /> Option</Button> : null}
          </div>
        ) : null}
        {f.type === "true_false" ? (
          <Field label="Correct answer" required>
            <div className="flex gap-2">{["true", "false"].map((v) => <Button key={v} type="button" variant={f.correct[0] === v ? "default" : "outline"} onClick={() => setF({ ...f, correct: [v] })}>{v === "true" ? "True" : "False"}</Button>)}</div>
          </Field>
        ) : null}
        {f.type === "match" ? (
          <div className="space-y-2">
            <div className="text-sm font-medium">Pairs (left ↔ right)</div>
            {f.pairs.map((p, i) => (
              <div key={i} className="flex gap-2">
                <Input value={p.left} aria-label="Left" placeholder="Left" onChange={(e) => setF({ ...f, pairs: f.pairs.map((x, j) => j === i ? { ...x, left: e.target.value } : x) })} />
                <Input value={p.right} aria-label="Right" placeholder="Right" onChange={(e) => setF({ ...f, pairs: f.pairs.map((x, j) => j === i ? { ...x, right: e.target.value } : x) })} />
                <Button size="icon" variant="ghost" aria-label="Remove pair" onClick={() => setF({ ...f, pairs: f.pairs.filter((_, j) => j !== i) })}><Trash2 /></Button>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setF({ ...f, pairs: [...f.pairs, { left: "", right: "" }] })}><Plus /> Pair</Button>
          </div>
        ) : null}
        {f.type === "short" ? <Field label="Accepted answers" hint="Separate alternatives with | (case-insensitive match)" required><Input value={f.accepted} onChange={(e) => setF({ ...f, accepted: e.target.value })} placeholder="Photosynthesis | photo-synthesis" /></Field> : null}
        {f.type === "long" ? (<><Field label="Model answer"><Textarea rows={3} value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} /></Field><Field label="Rubric hint for evaluators"><Input value={f.rubric_hint} onChange={(e) => setF({ ...f, rubric_hint: e.target.value })} placeholder="2 marks definition, 3 marks example…" /></Field></>) : null}
        {f.type === "file_upload" ? <p className="text-xs text-muted-foreground">Students upload a file; evaluators grade manually with the rubric hint.</p> : null}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={pending} onClick={submit}>Save</Button></div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- CSV import ---------------- */
const TEMPLATE = `type,text,difficulty,marks,chapter,tags,option_a,option_b,option_c,option_d,correct,pairs,model_answer
mcq,Which is a primary colour?,easy,1,Introduction,colours,Red,Green,Purple,Orange,a,,
mcq,Select all prime numbers,medium,2,,maths,2,4,7,9,a|c,,
true_false,The sun is a star.,easy,1,,,,,,,true,,
match,Match the capital,medium,2,,,,,,,,India=New Delhi|France=Paris,
short,What gas do plants absorb?,easy,1,,,,,,,Carbon dioxide|CO2,,
long,Explain the water cycle.,hard,5,,,,,,,,,Evaporation → condensation → precipitation
file_upload,Upload your lab report.,medium,10,,,,,,,,,`;

function ImportDialog({ open, onClose, subjects, defaultSubject }: { open: boolean; onClose: () => void; subjects: QBData["subjects"]; defaultSubject: string }) {
  const [pending, start] = React.useTransition();
  const [subject, setSubject] = React.useState(defaultSubject || subjects[0]?.id || "");
  const [rows, setRows] = React.useState<Record<string, string>[]>([]);
  const [result, setResult] = React.useState<{ inserted: number; errors: string[] } | null>(null);
  React.useEffect(() => { setSubject(defaultSubject || subjects[0]?.id || ""); setRows([]); setResult(null); }, [open, defaultSubject, subjects]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Import questions from CSV" description="Columns: type, text, difficulty, marks, chapter (title), tags, option_a..d, correct (a|c / true / accepted answers), pairs (L=R|L=R), model_answer.">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Subject" className="min-w-48"><Select value={subject} onChange={(e) => setSubject(e.target.value)}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
          <Button variant="outline" onClick={() => downloadText("question-template.csv", TEMPLATE)}><Download /> Template</Button>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="text-sm" onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; Papa.parse<Record<string, string>>(file, { header: true, skipEmptyLines: true, complete: (res) => { setRows(res.data); setResult(null); toast.info(`${res.data.length} rows parsed`); } }); }} />
        </div>
        {rows.length ? <div className="max-h-48 overflow-auto rounded-lg border text-xs"><table className="w-full"><thead className="bg-muted"><tr>{Object.keys(rows[0]).slice(0, 6).map((k) => <th key={k} className="px-2 py-1 text-left">{k}</th>)}</tr></thead><tbody>{rows.slice(0, 20).map((r, i) => <tr key={i} className="border-t">{Object.keys(rows[0]).slice(0, 6).map((k) => <td key={k} className="max-w-48 truncate px-2 py-1">{r[k]}</td>)}</tr>)}</tbody></table></div> : null}
        {result ? <div className="rounded-lg bg-muted p-3 text-sm"><div className="font-semibold text-green">{result.inserted} imported</div>{result.errors.length ? <ul className="mt-1 max-h-32 list-disc overflow-auto pl-5 text-xs text-destructive">{result.errors.map((e, i) => <li key={i}>{e}</li>)}</ul> : null}</div> : null}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Close</Button><Button loading={pending} disabled={!rows.length || !subject} onClick={() => start(async () => { const r = await bulkImportQuestions({ subject_id: subject, rows }); if (r.ok) { setResult(r.data!); toast.success(`${r.data!.inserted} questions imported`); } else toast.error(r.error); })}><Upload /> Import {rows.length ? `(${rows.length})` : ""}</Button></div>
      </DialogContent>
    </Dialog>
  );
}
