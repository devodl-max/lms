"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Save, Eye, Shuffle, Video, Trash2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch, Checkbox, Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/blocks";
import { TYPE_LABEL, type QuestionType } from "@/lib/faculty/questions";
import { saveQuiz, previewQuiz, deleteQuiz, type QuizInput } from "./actions";

export type BuilderData = {
  subjects: { id: string; code: string; name: string }[];
  chapters: { id: string; title: string; subject_id: string; module: string }[];
  questions: { id: string; text: string; type: string; difficulty: string; chapter_id: string | null; subject_id: string; marks: number }[];
  videos: { id: string; title: string; chapter_id: string; subject_id: string }[];
  quiz: (Partial<QuizInput> & { id?: string }) | null;
};

export function QuizBuilder({ data, basePath = "/faculty/quizzes" }: { data: BuilderData; basePath?: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const q0 = data.quiz;
  const [f, setF] = React.useState<QuizInput>({
    id: q0?.id, title: q0?.title ?? "", subject_id: q0?.subject_id ?? data.subjects[0]?.id ?? "", chapter_id: q0?.chapter_id ?? null, mode: q0?.mode ?? "rules",
    selection_rules: q0?.selection_rules ?? { count: 5, difficulty: { easy: 2, medium: 2, hard: 1 }, chapter_ids: [] }, question_ids: q0?.question_ids ?? [],
    randomise: q0?.randomise ?? true, attempts_allowed: q0?.attempts_allowed ?? 3, pass_percent: q0?.pass_percent ?? 40, time_limit_minutes: q0?.time_limit_minutes ?? null, due_date: q0?.due_date ?? null,
    quiz_type: q0?.quiz_type ?? "chapter_end",
    is_embedded_in_video: q0?.is_embedded_in_video ?? false, content_item_id: q0?.content_item_id ?? null, video_timestamp: q0?.video_timestamp ?? null, published: q0?.published ?? false,
  });
  const [preview, setPreview] = React.useState<{ id: string; type: string; difficulty: string; marks: number; text: string; options: { key: string; text: string }[] }[] | null>(null);
  const [qFilter, setQFilter] = React.useState("");
  const chapters = data.chapters.filter((c) => c.subject_id === f.subject_id);
  const pool = data.questions.filter((q) => q.subject_id === f.subject_id && (!qFilter || q.text.toLowerCase().includes(qFilter.toLowerCase())));
  const videos = data.videos.filter((v) => v.subject_id === f.subject_id && (!f.chapter_id || v.chapter_id === f.chapter_id));
  const diffSum = f.selection_rules.difficulty.easy + f.selection_rules.difficulty.medium + f.selection_rules.difficulty.hard;
  const set = (patch: Partial<QuizInput>) => setF({ ...f, ...patch });

  const save = (published?: boolean) => start(async () => {
    const r = await saveQuiz({ ...f, published: published ?? f.published });
    if (r.ok) { toast.success(published ? "Quiz published" : "Quiz saved"); router.push(`${basePath}/${r.data!.id}`); router.refresh(); } else toast.error(r.error);
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <div className="ssu-card space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Chapter 1 quiz" /></Field>
            <Field label="Subject" required><Select value={f.subject_id} onChange={(e) => set({ subject_id: e.target.value, chapter_id: null, question_ids: [], content_item_id: null })}>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
            <Field label="Quiz type" hint={f.is_embedded_in_video ? "Embedded in a video (checkpoint) — set below." : f.quiz_type === "chapter_end" ? "Mandatory: learners must pass it to unlock the next chapter." : f.quiz_type === "term" ? "Term / internal assessment for the subject; does not lock chapters." : "Optional practice; does not lock chapters."}>
              <Select value={f.is_embedded_in_video ? "video" : f.quiz_type} disabled={f.is_embedded_in_video} onChange={(e) => set({ quiz_type: e.target.value as QuizInput["quiz_type"] })}>
                <option value="chapter_end">End-of-chapter quiz (mandatory)</option>
                <option value="term">Term quiz</option>
                <option value="practice">Practice / other</option>
                {f.is_embedded_in_video ? <option value="video">Video checkpoint</option> : null}
              </Select>
            </Field>
            <Field label="Scope" hint="Chapter quizzes drive unlock rules; subject quizzes are standalone."><Select value={f.chapter_id ?? ""} onChange={(e) => set({ chapter_id: e.target.value || null })}><option value="">Whole subject</option>{chapters.map((c) => <option key={c.id} value={c.id}>{c.module} › {c.title}</option>)}</Select></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Attempts allowed"><Input type="number" min={1} max={99} value={f.attempts_allowed} onChange={(e) => set({ attempts_allowed: Number(e.target.value) })} /></Field>
            <Field label="Pass %"><Input type="number" min={0} max={100} value={f.pass_percent} onChange={(e) => set({ pass_percent: Number(e.target.value) })} /></Field>
            <Field label="Time limit (min)"><Input type="number" min={0} value={f.time_limit_minutes ?? ""} onChange={(e) => set({ time_limit_minutes: e.target.value ? Number(e.target.value) : null })} placeholder="none" /></Field>
            <Field label="Due date" hint="Shows on calendars"><Input type="date" value={f.due_date ?? ""} onChange={(e) => set({ due_date: e.target.value || null })} /></Field>
            <div className="flex items-end gap-2 pb-2"><Switch id="rand" checked={f.randomise} onCheckedChange={(v) => set({ randomise: v })} /><label htmlFor="rand" className="text-sm"><Shuffle className="mr-1 inline h-4 w-4" />Randomise</label></div>
          </div>
        </div>

        <Tabs value={f.mode} onValueChange={(v) => set({ mode: v as "rules" | "explicit" })}>
          <TabsList><TabsTrigger value="rules">Selection rules</TabsTrigger><TabsTrigger value="explicit">Pick questions ({f.question_ids.length})</TabsTrigger></TabsList>
          <TabsContent value="rules" className="ssu-card space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Questions per attempt"><Input type="number" min={1} max={100} value={f.selection_rules.count} onChange={(e) => set({ selection_rules: { ...f.selection_rules, count: Number(e.target.value) } })} /></Field>
              {(["easy", "medium", "hard"] as const).map((d) => <Field key={d} label={`${d}`}><Input type="number" min={0} value={f.selection_rules.difficulty[d]} onChange={(e) => set({ selection_rules: { ...f.selection_rules, difficulty: { ...f.selection_rules.difficulty, [d]: Number(e.target.value) } } })} /></Field>)}
            </div>
            <p className="text-xs text-muted-foreground">Difficulty mix totals {diffSum} of {f.selection_rules.count}; the remainder is filled from any difficulty. {diffSum > f.selection_rules.count ? <span className="text-destructive">Mix exceeds count.</span> : null}</p>
            <div>
              <div className="mb-1 text-sm font-medium">Chapter coverage <span className="text-xs text-muted-foreground">(none = scope default)</span></div>
              <div className="flex flex-wrap gap-2">{chapters.map((c) => { const on = f.selection_rules.chapter_ids.includes(c.id); return <button key={c.id} type="button" onClick={() => set({ selection_rules: { ...f.selection_rules, chapter_ids: on ? f.selection_rules.chapter_ids.filter((x) => x !== c.id) : [...f.selection_rules.chapter_ids, c.id] } })} className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-white" : "bg-card hover:bg-muted"}`}>{c.title}</button>; })}</div>
            </div>
          </TabsContent>
          <TabsContent value="explicit" className="ssu-card space-y-2 p-4">
            <Input value={qFilter} onChange={(e) => setQFilter(e.target.value)} placeholder="Filter questions…" aria-label="Filter questions" />
            <div className="max-h-80 overflow-y-auto rounded-lg border">
              {pool.length === 0 ? <div className="p-4 text-sm text-muted-foreground">No questions in the bank for this subject.</div> : pool.map((q) => (
                <label key={q.id} className="flex cursor-pointer items-start gap-2 border-b p-2 text-sm last:border-0 hover:bg-muted/50">
                  <Checkbox checked={f.question_ids.includes(q.id)} onCheckedChange={(v) => set({ question_ids: v ? [...f.question_ids, q.id] : f.question_ids.filter((x) => x !== q.id) })} />
                  <span className="min-w-0 flex-1"><Badge variant="muted" className="mr-1">{TYPE_LABEL[q.type as QuestionType] ?? q.type}</Badge><Badge variant="outline" className="mr-1">{q.difficulty}</Badge><span className="text-xs text-muted-foreground">{q.marks}m · </span>{q.text}</span>
                </label>
              ))}
            </div>
          </TabsContent>
        </Tabs>

        <div className="ssu-card space-y-3 p-4">
          <div className="flex items-center gap-2"><Switch id="emb" checked={f.is_embedded_in_video} onCheckedChange={(v) => set({ is_embedded_in_video: v })} /><label htmlFor="emb" className="text-sm font-medium"><Video className="mr-1 inline h-4 w-4" />Embed in a video as a checkpoint</label></div>
          {f.is_embedded_in_video ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Video" required><Select value={f.content_item_id ?? ""} onChange={(e) => set({ content_item_id: e.target.value || null })}><option value="">Select video…</option>{videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}</Select></Field>
              <Field label="Timestamp (seconds)"><Input type="number" min={0} value={f.video_timestamp ?? 0} onChange={(e) => set({ video_timestamp: Number(e.target.value) })} /></Field>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" loading={pending} onClick={() => start(async () => { const r = await previewQuiz(f); if (r.ok) setPreview(r.data ?? []); else toast.error(r.error); })}><Eye /> Preview</Button>
          <Button variant="secondary" loading={pending} onClick={() => save(false)}><Save /> Save draft</Button>
          <Button variant="success" loading={pending} onClick={() => save(true)}><CheckCircle2 /> Save & publish</Button>
          {f.id ? <Button variant="ghost" className="ml-auto text-destructive" onClick={() => { if (confirm("Delete this quiz and its attempts?")) start(async () => { const r = await deleteQuiz({ id: f.id }); if (r.ok) { toast.success("Deleted"); router.push(basePath); } else toast.error(r.error); }); }}><Trash2 /> Delete</Button> : null}
        </div>
      </div>

      <aside className="ssu-card p-4">
        <h3 className="mb-2 font-display text-lg font-semibold">Preview</h3>
        {!preview ? <EmptyState icon={Eye} title="No preview yet" description="Click Preview to see a sample paper exactly as a student would." className="py-8" /> : preview.length === 0 ? <EmptyState icon={Eye} title="No matching questions" description="Add questions to the bank or relax the rules." className="py-8" /> : (
          <ol className="space-y-3 text-sm">
            {preview.map((p, i) => (
              <li key={p.id} className="rounded-lg border p-3">
                <div className="mb-1 flex items-center gap-1 text-xs"><Badge variant="muted">Q{i + 1}</Badge><Badge variant="outline">{p.difficulty}</Badge><span className="text-muted-foreground">{p.marks} mark{p.marks === 1 ? "" : "s"}</span></div>
                <div>{p.text}</div>
                {p.options.length ? <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{p.options.map((o) => <li key={o.key}><b className="uppercase">{o.key}.</b> {o.text}</li>)}</ul> : null}
              </li>
            ))}
            <li className="text-right text-xs text-muted-foreground">Total {preview.reduce((s, p) => s + p.marks, 0)} marks</li>
          </ol>
        )}
      </aside>
    </div>
  );
}
