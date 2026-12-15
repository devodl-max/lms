"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Save, Plus, Trash2, Shuffle, Lock, Copy, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/blocks";
import { QUESTION_TYPES, TYPE_LABEL, type QuestionType } from "@/lib/faculty/questions";
import { savePaper, generatePaper, createSet, lockPaper, deletePaper, type PaperSection } from "./actions";

export type PaperQuestion = { id: string; type: string; difficulty: string; marks: number; text: string; options: { key: string; text: string }[]; chapter: string };
export type PaperBuilderData = {
  subjects: { id: string; code: string; name: string }[];
  chapters: { id: string; title: string; subject_id: string; module: string }[];
  paper: { id: string; subject_id: string; title: string; set_no: number; locked: boolean; total_marks: number; sections: PaperSection[]; layout: string[][]; generated_at?: string } | null;
  questions: Record<string, PaperQuestion>;
  sets: { id: string; set_no: number; locked: boolean }[];
};

const defaultSections = (): PaperSection[] => [
  { title: "Section A — Objective", type: "mcq", count: 10, marks_each: 1, difficulty: { easy: 5, medium: 3, hard: 2 }, chapter_ids: [] },
  { title: "Section B — Short answers", type: "short", count: 5, marks_each: 4, difficulty: { easy: 0, medium: 3, hard: 2 }, chapter_ids: [] },
  { title: "Section C — Long answers", type: "long", count: 4, marks_each: 10, difficulty: { easy: 0, medium: 2, hard: 2 }, chapter_ids: [] },
];

export function PaperBuilder({ data }: { data: PaperBuilderData }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const p0 = data.paper;
  const [subject, setSubject] = React.useState(p0?.subject_id ?? data.subjects[0]?.id ?? "");
  const [title, setTitle] = React.useState(p0?.title ?? "");
  const [sections, setSections] = React.useState<PaperSection[]>(p0?.sections?.length ? p0.sections : defaultSections());
  const locked = !!p0?.locked;
  const chapters = data.chapters.filter((c) => c.subject_id === subject);
  const planned = sections.reduce((s, x) => s + x.count * x.marks_each, 0);
  const upd = (i: number, patch: Partial<PaperSection>) => setSections(sections.map((s, j) => j === i ? { ...s, ...patch } : s));
  const run = (fn: () => Promise<{ ok: true; data?: unknown } | { ok: false; error: string }>, msg: string, after?: (d: unknown) => void) => start(async () => { const r = await fn(); if (r.ok) { toast.success(msg); after?.(r.data); router.refresh(); } else toast.error(r.error); });

  return (
    <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
      <aside className="space-y-4">
        <div className="ssu-card space-y-3 p-4">
          <Field label="Subject" required><Select value={subject} disabled={!!p0} onChange={(e) => { setSubject(e.target.value); setSections(sections.map((s) => ({ ...s, chapter_ids: [] }))); }}>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
          <Field label="Paper title" required><Input value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} placeholder="Term-end examination — Dec 2026" /></Field>
          {p0 ? <div className="flex flex-wrap gap-1"><Badge variant="gold">Set {p0.set_no}</Badge>{locked ? <Badge variant="destructive"><Lock className="h-3 w-3" /> Locked</Badge> : <Badge variant="muted">Editable</Badge>}<Badge variant="outline">{p0.total_marks} marks</Badge></div> : null}
        </div>
        <div className="space-y-3">
          <div className="flex items-center justify-between"><h3 className="font-display text-lg font-semibold">Sections</h3><span className="text-xs text-muted-foreground">Planned {planned} marks</span></div>
          {sections.map((s, i) => (
            <div key={i} className="ssu-card space-y-2 p-3">
              <div className="flex gap-2"><Input value={s.title} disabled={locked} aria-label="Section title" onChange={(e) => upd(i, { title: e.target.value })} /><Button size="icon" variant="ghost" disabled={locked} aria-label="Remove section" onClick={() => setSections(sections.filter((_, j) => j !== i))}><Trash2 /></Button></div>
              <div className="grid grid-cols-3 gap-2">
                <Field label="Type"><Select value={s.type} disabled={locked} onChange={(e) => upd(i, { type: e.target.value as QuestionType })}>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</Select></Field>
                <Field label="Count"><Input type="number" min={1} disabled={locked} value={s.count} onChange={(e) => upd(i, { count: Number(e.target.value) })} /></Field>
                <Field label="Marks each"><Input type="number" min={0.5} step={0.5} disabled={locked} value={s.marks_each} onChange={(e) => upd(i, { marks_each: Number(e.target.value) })} /></Field>
              </div>
              <div className="grid grid-cols-3 gap-2">{(["easy", "medium", "hard"] as const).map((d) => <Field key={d} label={d}><Input type="number" min={0} disabled={locked} value={s.difficulty[d]} onChange={(e) => upd(i, { difficulty: { ...s.difficulty, [d]: Number(e.target.value) } })} /></Field>)}</div>
              <div className="flex flex-wrap gap-1">{chapters.map((c) => { const on = s.chapter_ids.includes(c.id); return <button key={c.id} type="button" disabled={locked} onClick={() => upd(i, { chapter_ids: on ? s.chapter_ids.filter((x) => x !== c.id) : [...s.chapter_ids, c.id] })} className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-primary bg-primary text-white" : "bg-card hover:bg-muted"}`}>{c.title}</button>; })}</div>
              {p0 && !locked ? <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => generatePaper({ id: p0.id, section: i }), "Section regenerated")}><RefreshCw /> Regenerate section</Button> : null}
            </div>
          ))}
          {!locked ? <Button size="sm" variant="outline" onClick={() => setSections([...sections, { title: `Section ${String.fromCharCode(65 + sections.length)}`, type: "mcq", count: 5, marks_each: 1, difficulty: { easy: 0, medium: 0, hard: 0 }, chapter_ids: [] }])}><Plus /> Section</Button> : null}
        </div>
        {!locked ? (
          <div className="flex flex-wrap gap-2">
            <Button loading={pending} onClick={() => run(() => savePaper({ id: p0?.id, subject_id: subject, title, sections }), p0 ? "Rules saved" : "Paper generated", (d) => { if (!p0) router.push(`/faculty/papers/${(d as { id: string }).id}`); })}><Save /> {p0 ? "Save rules" : "Save & generate"}</Button>
            {p0 ? <Button variant="gold" loading={pending} onClick={() => run(() => generatePaper({ id: p0.id }), "Paper regenerated")}><Shuffle /> Generate</Button> : null}
          </div>
        ) : null}
        {p0 ? (
          <div className="ssu-card space-y-2 p-4">
            <div className="text-sm font-semibold">Sets</div>
            <div className="flex flex-wrap gap-1">{data.sets.map((s) => <Link key={s.id} href={`/faculty/papers/${s.id}`} className={`rounded-full border px-3 py-1 text-xs ${s.id === p0.id ? "border-primary bg-primary text-white" : "hover:bg-muted"}`}>Set {s.set_no}{s.locked ? " 🔒" : ""}</Link>)}</div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => createSet({ id: p0.id }), "New set created", (d) => router.push(`/faculty/papers/${(d as { id: string }).id}`))}><Copy /> New set</Button>
              <Button size="sm" variant="outline" asChild><Link href={`/faculty/papers/${p0.id}/print`} target="_blank"><Printer /> Print preview</Link></Button>
              {!locked ? <Button size="sm" variant="destructive" loading={pending} onClick={() => { if (confirm("Lock this paper? No further edits will be possible.")) run(() => lockPaper({ id: p0.id }), "Paper locked"); }}><Lock /> Lock</Button> : null}
              {!locked ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { if (confirm("Delete this paper?")) run(() => deletePaper({ id: p0.id }), "Deleted", () => router.push("/faculty/papers")); }} aria-label="Delete paper"><Trash2 /></Button> : null}
            </div>
          </div>
        ) : null}
      </aside>

      <section className="ssu-card p-6">
        {!p0 ? <EmptyState icon={Shuffle} title="Preview appears after generation" description="Save the rules to pick random questions from the bank by type, difficulty and chapter coverage." /> : (
          <div className="space-y-6">
            <div className="border-b pb-3 text-center">
              <div className="font-display text-xl font-semibold">{p0.title}</div>
              <div className="text-sm text-muted-foreground">{data.subjects.find((s) => s.id === p0.subject_id)?.name} · Set {p0.set_no} · Total {p0.total_marks} marks</div>
            </div>
            {p0.sections.map((s, si) => {
              const qs = (p0.layout[si] ?? []).map((id) => data.questions[id]).filter(Boolean);
              return (
                <div key={si}>
                  <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">{s.title}</h4><span className="text-xs text-muted-foreground">{qs.length}/{s.count} × {s.marks_each} = {qs.length * s.marks_each} marks{qs.length < s.count ? <span className="ml-2 text-destructive">bank short by {s.count - qs.length}</span> : null}</span></div>
                  <ol className="space-y-2">
                    {qs.map((q, qi) => (
                      <li key={q.id} className="rounded-lg border p-3 text-sm">
                        <div className="flex items-start gap-2"><span className="font-semibold">{qi + 1}.</span><div className="min-w-0 flex-1">{q.text}{q.options.length ? <ul className="mt-1 grid gap-0.5 text-xs text-muted-foreground sm:grid-cols-2">{q.options.map((o) => <li key={o.key}><b className="uppercase">{o.key})</b> {o.text}</li>)}</ul> : null}</div><span className="shrink-0 text-xs text-muted-foreground">[{s.marks_each}] <Badge variant="outline">{q.difficulty}</Badge></span></div>
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
