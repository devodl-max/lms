"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BookOpen, Plus, Pencil, Trash2, ChevronDown, ChevronRight, Link2, Copy, Layers3, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/blocks";
import { cn } from "@/lib/utils";
import { ActionDialog, ActionButton } from "../../_components/p1-action-dialog";
import { Pill } from "../../_components/p1-ui";
import { upsertSubject, deleteSubject, upsertModule, deleteModule, upsertChapter, deleteChapter, setPrerequisiteChain, cloneCurriculumAction } from "../actions";

export type TreeChapter = { id: string; order: number; title: string; prerequisite_chapter_id: string | null; estimated_hours: number; unlock_type: string };
export type TreeModule = { id: string; order: number; title: string; description: string | null; chapters: TreeChapter[] };
export type TreeSubject = { id: string; code: string; name: string; credits: number; type: "core" | "elective" | "project"; description: string | null; modules: TreeModule[] };
export type TreeSemester = { id: string; number: number; credits_required: number; subjects: TreeSubject[] };

const TYPE_OPTS = [{ value: "core", label: "Core" }, { value: "elective", label: "Elective" }, { value: "project", label: "Project" }];
const UNLOCK_OPTS = [{ value: "prev_quiz_passed", label: "Previous chapter quiz passed" }, { value: "prev_completed", label: "Previous chapter completed" }, { value: "none", label: "Always unlocked" }];

export function CurriculumTree({ programId, tree, otherPrograms }: { programId: string; tree: TreeSemester[]; otherPrograms: { id: string; code: string; name: string }[] }) {
  const router = useRouter();
  const totalSubjects = tree.reduce((s, t) => s + t.subjects.length, 0);
  return (
    <div className="space-y-4">
      <div className="ssu-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex items-center gap-2 text-sm"><Layers3 className="h-4 w-4 text-primary" /> <b>{totalSubjects}</b> subjects · <b>{tree.reduce((s, t) => s + t.subjects.reduce((a, x) => a + x.modules.length, 0), 0)}</b> modules · <b>{tree.reduce((s, t) => s + t.subjects.reduce((a, x) => a + x.modules.reduce((b, m) => b + m.chapters.length, 0), 0), 0)}</b> chapters</div>
        <ActionDialog label="Clone curriculum from another program" icon={Copy} variant="outline" title="Clone curriculum" description="Copies subjects, modules, chapters and content items into this program (existing subject codes are kept, chapters are appended)."
          disabled={!otherPrograms.length}
          fields={[{ name: "from", label: "Source program", type: "select", required: true, options: otherPrograms.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })) }]}
          confirmLabel="Clone" action={(v) => cloneCurriculumAction({ fromProgramId: v.from, toProgramId: programId })} />
      </div>

      {tree.map((sem) => (
        <section key={sem.id} className="ssu-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold">Semester {sem.number} <span className="text-sm font-normal text-muted-foreground">· {sem.subjects.reduce((a, s) => a + s.credits, 0)}/{sem.credits_required} credits</span></h3>
            <ActionDialog label="Add subject" icon={Plus} variant="gold" title={`New subject · Semester ${sem.number}`}
              fields={[{ name: "code", label: "Code", required: true, placeholder: "MBA101" }, { name: "name", label: "Name", required: true }, { name: "credits", label: "Credits", type: "number", required: true, defaultValue: 4 }, { name: "type", label: "Type", type: "select", options: TYPE_OPTS }, { name: "description", label: "Description", type: "textarea" }]}
              confirmLabel="Create" action={(v) => upsertSubject({ programId, semesterId: sem.id, code: v.code, name: v.name, credits: Number(v.credits), type: v.type as "core" | "elective" | "project", description: v.description })} />
          </div>
          {sem.subjects.length === 0 ? <EmptyState icon={BookOpen} title="No subjects in this semester" className="py-6" /> : (
            <div className="space-y-2">
              {sem.subjects.map((s) => <SubjectNode key={s.id} programId={programId} semesterId={sem.id} subject={s} onChanged={() => router.refresh()} />)}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

function SubjectNode({ programId, semesterId, subject, onChanged }: { programId: string; semesterId: string; subject: TreeSubject; onChanged: () => void }) {
  const [open, setOpen] = React.useState(true);
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "Collapse" : "Expand"} className="rounded p-1 hover:bg-muted">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
        <BookOpen className="h-4 w-4 text-primary" />
        <span className="font-mono text-sm font-bold">{subject.code}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{subject.name}</span>
        <Badge variant={subject.type === "core" ? "default" : subject.type === "project" ? "gold" : "secondary"}>{subject.type}</Badge>
        <Pill tone="muted">{subject.credits} cr</Pill>
        <Pill tone="muted">{subject.modules.length} modules</Pill>
        <Button asChild size="sm" variant="gold"><Link href={`/admin/programs/${programId}/subjects/${subject.id}`}><FileText /> Manage content</Link></Button>
        <ActionDialog label="Edit" icon={Pencil} variant="ghost" title={`Edit ${subject.code}`}
          fields={[{ name: "code", label: "Code", required: true, defaultValue: subject.code }, { name: "name", label: "Name", required: true, defaultValue: subject.name }, { name: "credits", label: "Credits", type: "number", required: true, defaultValue: subject.credits }, { name: "type", label: "Type", type: "select", options: TYPE_OPTS, defaultValue: subject.type }, { name: "description", label: "Description", type: "textarea", defaultValue: subject.description ?? "" }]}
          confirmLabel="Save" action={(v) => upsertSubject({ id: subject.id, programId, semesterId, code: v.code, name: v.name, credits: Number(v.credits), type: v.type as "core" | "elective" | "project", description: v.description })} onDone={onChanged} />
        <ActionDialog label="Add module" icon={Plus} variant="outline" title={`New module in ${subject.code}`} fields={[{ name: "title", label: "Title", required: true, placeholder: "Unit 1 · Introduction" }, { name: "description", label: "Description", type: "textarea" }]} confirmLabel="Create" action={(v) => upsertModule({ programId, subjectId: subject.id, title: v.title, description: v.description })} onDone={onChanged} />
        <ActionDialog label="" icon={Trash2} variant="ghost" title={`Delete ${subject.code}?`} description="Deletes its modules, chapters and content. Results referencing it will be removed too." confirmLabel="Delete subject" action={() => deleteSubject({ id: subject.id, programId })} onDone={onChanged} />
      </div>
      {open ? (
        <div className="border-t px-3 pb-3 pt-2">
          {subject.modules.length === 0 ? <p className="py-2 text-sm text-muted-foreground">No modules yet — add one to start building chapters.</p> : (
            <ol className="space-y-2">
              {subject.modules.map((m) => <ModuleNode key={m.id} programId={programId} subjectId={subject.id} module={m} onChanged={onChanged} />)}
            </ol>
          )}
        </div>
      ) : null}
    </div>
  );
}

function ModuleNode({ programId, subjectId, module: m, onChanged }: { programId: string; subjectId: string; module: TreeModule; onChanged: () => void }) {
  const chained = m.chapters.length > 1 && m.chapters.slice(1).every((c, i) => c.prerequisite_chapter_id === m.chapters[i].id);
  const [toggling, setToggling] = React.useState(false);
  async function toggleChain(v: boolean) {
    setToggling(true);
    const r = await setPrerequisiteChain({ moduleId: m.id, programId, enabled: v });
    setToggling(false);
    if (r.ok) { toast.success(r.message ?? "Updated"); onChanged(); } else toast.error(r.error);
  }
  return (
    <li className="rounded-lg bg-muted/40 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{m.order}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.title}</span>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Each chapter requires the previous one"><Link2 className="h-3 w-3" /> Chain prerequisites <Switch checked={chained} disabled={toggling || m.chapters.length < 2} onCheckedChange={toggleChain} aria-label="Toggle prerequisite chain" /></label>
        <ActionDialog label="Chapter" icon={Plus} variant="outline" title={`New chapter in ${m.title}`} description="New chapters are chained to the previous chapter by default."
          fields={[{ name: "title", label: "Title", required: true }, { name: "estimated_hours", label: "Estimated hours", type: "number", defaultValue: 2 }, { name: "unlock_type", label: "Unlock rule", type: "select", options: UNLOCK_OPTS }]}
          confirmLabel="Create" action={(v) => upsertChapter({ programId, moduleId: m.id, title: v.title, estimated_hours: Number(v.estimated_hours), unlock_type: v.unlock_type as "prev_quiz_passed" | "prev_completed" | "none" })} onDone={onChanged} />
        <ActionDialog label="" icon={Pencil} variant="ghost" title="Edit module" fields={[{ name: "title", label: "Title", required: true, defaultValue: m.title }, { name: "order", label: "Order", type: "number", defaultValue: m.order }, { name: "description", label: "Description", type: "textarea", defaultValue: m.description ?? "" }]} confirmLabel="Save" action={(v) => upsertModule({ id: m.id, programId, subjectId, title: v.title, order: Number(v.order), description: v.description })} onDone={onChanged} />
        <ActionDialog label="" icon={Trash2} variant="ghost" title="Delete module?" description="Chapters and content inside are deleted." confirmLabel="Delete" action={() => deleteModule({ id: m.id, programId })} onDone={onChanged} />
      </div>
      {m.chapters.length ? (
        <ol className="mt-2 space-y-1 pl-8">
          {m.chapters.map((c) => {
            const prereq = m.chapters.find((x) => x.id === c.prerequisite_chapter_id);
            return (
              <li key={c.id} className={cn("flex flex-wrap items-center gap-2 rounded-md bg-card px-2 py-1 text-sm")}>
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">{m.order}.{c.order}</span>
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <Pill tone="muted">{c.estimated_hours}h</Pill>
                {prereq ? <Pill tone="gold" icon={Link2} title={`Requires: ${prereq.title}`}>after {m.order}.{prereq.order}</Pill> : <Pill tone="green">open</Pill>}
                <ActionDialog label="" icon={Pencil} variant="ghost" title="Edit chapter"
                  fields={[{ name: "title", label: "Title", required: true, defaultValue: c.title }, { name: "order", label: "Order", type: "number", defaultValue: c.order }, { name: "estimated_hours", label: "Estimated hours", type: "number", defaultValue: c.estimated_hours }, { name: "prerequisite", label: "Prerequisite chapter", type: "select", options: [{ value: "", label: "None" }, ...m.chapters.filter((x) => x.id !== c.id).map((x) => ({ value: x.id, label: `${m.order}.${x.order} ${x.title}` }))], defaultValue: c.prerequisite_chapter_id ?? "" }, { name: "unlock_type", label: "Unlock rule", type: "select", options: UNLOCK_OPTS, defaultValue: c.unlock_type }]}
                  confirmLabel="Save" action={(v) => upsertChapter({ id: c.id, programId, moduleId: m.id, title: v.title, order: Number(v.order), estimated_hours: Number(v.estimated_hours), prerequisite_chapter_id: v.prerequisite || null, unlock_type: v.unlock_type as "prev_quiz_passed" | "prev_completed" | "none" })} onDone={onChanged} />
                <ActionButton label="" icon={Trash2} variant="ghost" action={() => deleteChapter({ id: c.id, programId })} onDone={onChanged} />
              </li>
            );
          })}
        </ol>
      ) : null}
    </li>
  );
}
