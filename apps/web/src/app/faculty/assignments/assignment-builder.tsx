"use client";
import * as React from "react";
import { istLocalToIso, isoToIstLocal } from "@/lib/timetable";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Save, Plus, Trash2, ShieldCheck, Users, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";
import { saveAssignment, deleteAssignment, type AssignmentInput } from "./actions";

export type AssignmentBuilderData = { subjects: { id: string; code: string; name: string }[]; chapters: { id: string; title: string; subject_id: string; module: string }[]; assignment: (Partial<AssignmentInput> & { id?: string }) | null; hasSubmissions?: boolean };

const toLocal = (iso: string | null | undefined) => (iso ? isoToIstLocal(iso) : ""); // deadlines are IST

export function AssignmentBuilder({ data }: { data: AssignmentBuilderData }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const a0 = data.assignment;
  const [f, setF] = React.useState<AssignmentInput>({
    id: a0?.id, subject_id: a0?.subject_id ?? data.subjects[0]?.id ?? "", chapter_id: a0?.chapter_id ?? null, title: a0?.title ?? "", instructions: a0?.instructions ?? "",
    rubric: a0?.rubric ?? [{ criterion: "Understanding of concepts", max: 40 }, { criterion: "Analysis & application", max: 40 }, { criterion: "Presentation & referencing", max: 20 }],
    due_at: a0?.due_at ?? null, resubmission_rule: a0?.resubmission_rule ?? { allowed: 1, late_days: 3, late_penalty_percent: 10 },
    turnitin_enabled: a0?.turnitin_enabled ?? true, peer_review: a0?.peer_review ?? false, group_assignment: a0?.group_assignment ?? false, max_marks: a0?.max_marks ?? 100,
  });
  const set = (p: Partial<AssignmentInput>) => setF({ ...f, ...p });
  const rubricTotal = f.rubric.reduce((s, r) => s + Number(r.max || 0), 0);
  const chapters = data.chapters.filter((c) => c.subject_id === f.subject_id);
  const save = () => start(async () => {
    const r = await saveAssignment({ ...f, due_at: f.due_at ? istLocalToIso(f.due_at) : null });
    if (r.ok) { toast.success("Assignment saved"); router.push(`/faculty/assignments/${r.data!.id}`); router.refresh(); } else toast.error(r.error);
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <div className="ssu-card space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <Field label="Subject" required><Select value={f.subject_id} onChange={(e) => set({ subject_id: e.target.value, chapter_id: null })}>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
            <Field label="Chapter"><Select value={f.chapter_id ?? ""} onChange={(e) => set({ chapter_id: e.target.value || null })}><option value="">—</option>{chapters.map((c) => <option key={c.id} value={c.id}>{c.module} › {c.title}</option>)}</Select></Field>
          </div>
          <Field label="Instructions" hint="Plain text / Markdown-style formatting is preserved."><Textarea rows={8} value={f.instructions} onChange={(e) => set({ instructions: e.target.value })} /></Field>
        </div>

        <div className="ssu-card space-y-2 p-4">
          <div className="flex items-center justify-between"><h3 className="font-display text-lg font-semibold">Rubric</h3><span className={`text-sm ${rubricTotal === Number(f.max_marks) ? "text-green" : "text-destructive"}`}>Total {rubricTotal} / {f.max_marks}</span></div>
          {f.rubric.map((r, i) => (
            <div key={i} className="flex gap-2">
              <Input value={r.criterion} aria-label="Criterion" placeholder="Criterion" onChange={(e) => set({ rubric: f.rubric.map((x, j) => j === i ? { ...x, criterion: e.target.value } : x) })} />
              <Input type="number" min={0} className="w-28" aria-label="Max marks" value={r.max} onChange={(e) => set({ rubric: f.rubric.map((x, j) => j === i ? { ...x, max: Number(e.target.value) } : x) })} />
              <Button size="icon" variant="ghost" aria-label="Remove criterion" onClick={() => set({ rubric: f.rubric.filter((_, j) => j !== i) })}><Trash2 /></Button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => set({ rubric: [...f.rubric, { criterion: "", max: 10 }] })}><Plus /> Criterion</Button>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="ssu-card space-y-3 p-4">
          <Field label="Max marks"><Input type="number" min={1} value={f.max_marks} onChange={(e) => set({ max_marks: Number(e.target.value) })} /></Field>
          <Field label="Due date & time"><Input type="datetime-local" value={toLocal(f.due_at)} onChange={(e) => set({ due_at: e.target.value || null })} /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Resubmits"><Input type="number" min={0} value={f.resubmission_rule.allowed} onChange={(e) => set({ resubmission_rule: { ...f.resubmission_rule, allowed: Number(e.target.value) } })} /></Field>
            <Field label="Late days"><Input type="number" min={0} value={f.resubmission_rule.late_days} onChange={(e) => set({ resubmission_rule: { ...f.resubmission_rule, late_days: Number(e.target.value) } })} /></Field>
            <Field label="Penalty %"><Input type="number" min={0} max={100} value={f.resubmission_rule.late_penalty_percent} onChange={(e) => set({ resubmission_rule: { ...f.resubmission_rule, late_penalty_percent: Number(e.target.value) } })} /></Field>
          </div>
          <div className="space-y-2 border-t pt-3">
            <label className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Turnitin similarity</span><Switch checked={f.turnitin_enabled} onCheckedChange={(v) => set({ turnitin_enabled: v })} aria-label="Turnitin" /></label>
            <label className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Peer review</span><Switch checked={f.peer_review} onCheckedChange={(v) => set({ peer_review: v })} aria-label="Peer review" /></label>
            <label className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2"><UsersRound className="h-4 w-4 text-primary" /> Group assignment</span><Switch checked={f.group_assignment} onCheckedChange={(v) => set({ group_assignment: v })} aria-label="Group assignment" /></label>
          </div>
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" loading={pending} onClick={save}><Save /> Save</Button>
          {f.id && !data.hasSubmissions ? <Button variant="ghost" className="text-destructive" onClick={() => { if (confirm("Delete this assignment?")) start(async () => { const r = await deleteAssignment({ id: f.id }); if (r.ok) { toast.success("Deleted"); router.push("/faculty/assignments"); } else toast.error(r.error); }); }} aria-label="Delete"><Trash2 /></Button> : null}
        </div>
      </aside>
    </div>
  );
}
