"use client";
import * as React from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Video, CalendarPlus, XCircle, Plus, Pencil, Trash2, ChevronUp, ChevronDown, FileVideo, FileText, FileAudio, Package, Link2, BookOpen, Eye, EyeOff, History, Upload, CloudUpload, ListChecks, Unlock, Lock, Download, Wand2, CheckCircle2, AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, Switch, Checkbox, Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/blocks";
import { cn, fmtDateTime, validContentName } from "@/lib/utils";
import * as A from "./actions";

export type CMItem = { id: string; type: string; title: string; order: number; primary_url: string | null; backup_url: string | null; file_ref: string | null; version: number; is_downloadable: boolean; published_at: string | null; duration_seconds: number | null; transcript: string | null; video_index: { t: number; label: string }[]; updated_at: string };
export type CMChapter = { id: string; title: string; order: number; prerequisite_chapter_id: string | null; unlock_rule: string; estimated_hours: number; items: CMItem[]; checkpoints: { id: string; title: string; video_timestamp: number; content_item_id: string | null; question_ids: string[]; pass_percent: number }[] };
export type CMModule = { id: string; title: string; description: string | null; order: number; chapters: CMChapter[] };
export type CMLiveClass = { id: string; chapter_id: string; title: string | null; starts_at: string; ends_at: string; join_url: string | null; status: string; batch: string };
export type CMData = { subject: { id: string; code: string; name: string; program: string }; batchId: string | null; modules: CMModule[]; questions: { id: string; type: string; chapter_id: string | null; difficulty: string; text: string }[]; students: { id: string; full_name: string; email: string | null }[]; downloadDefault?: boolean; liveClasses?: CMLiveClass[]; batchSemesters?: { id: string; label: string }[] };

const TYPE_ICON: Record<string, React.ElementType> = { video: FileVideo, pdf: FileText, doc: FileText, ppt: FileText, audio: FileAudio, scorm: Package, xapi: Package, link: Link2, reading: BookOpen };
const TYPES = ["video", "pdf", "doc", "ppt", "audio", "scorm", "xapi", "link", "reading"];
const UNLOCK: { v: string; l: string }[] = [{ v: "prev_quiz_passed", l: "Pass previous chapter quiz" }, { v: "prev_content_completed", l: "Complete previous chapter content" }, { v: "none", l: "No rule (always open)" }];

function useAction() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const run = React.useCallback(<T,>(p: Promise<{ ok: true; data?: T } | { ok: false; error: string }>, success?: string, after?: (d?: T) => void) => {
    start(async () => {
      const r = await p;
      if (r.ok) { if (success) toast.success(success); after?.(r.data); router.refresh(); } else toast.error(r.error);
    });
  }, [router]);
  return { pending, run };
}

export function ContentManager({ data }: { data: CMData }) {
  const { subject, modules } = data;
  const allChapters = modules.flatMap((m) => m.chapters.map((c) => ({ ...c, moduleTitle: m.title, moduleOrder: m.order })));
  const [selected, setSelected] = React.useState<string | null>(allChapters[0]?.id ?? null);
  const chapter = allChapters.find((c) => c.id === selected) ?? null;
  const { pending, run } = useAction();
  const [moduleDlg, setModuleDlg] = React.useState<{ open: boolean; mod?: CMModule }>({ open: false });
  const [chapterDlg, setChapterDlg] = React.useState<{ open: boolean; moduleId?: string; ch?: CMChapter }>({ open: false });
  const [itemDlg, setItemDlg] = React.useState<{ open: boolean; item?: CMItem }>({ open: false });
  const [versionsFor, setVersionsFor] = React.useState<CMItem | null>(null);
  const [checkpointFor, setCheckpointFor] = React.useState<CMItem | null>(null);
  const [editCp, setEditCp] = React.useState<string | null>(null);
  const [unlockOpen, setUnlockOpen] = React.useState(false);
  const [liveOpen, setLiveOpen] = React.useState(false);
  const liveForChapter = (data.liveClasses ?? []).filter((l) => l.chapter_id === chapter?.id);

  const move = (ids: string[], id: string, dir: -1 | 1) => { const i = ids.indexOf(id); const j = i + dir; if (j < 0 || j >= ids.length) return null; const next = [...ids]; [next[i], next[j]] = [next[j], next[i]]; return next; };

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      {/* Curriculum tree */}
      <aside className="ssu-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Curriculum</h2>
          <Button size="sm" variant="gold" onClick={() => setModuleDlg({ open: true })}><Plus /> Module</Button>
        </div>
        {modules.length === 0 ? <EmptyState icon={BookOpen} title="No modules yet" description="Start by adding a module (unit), then chapters inside it." className="py-8" /> : null}
        <ol className="space-y-3">
          {modules.map((m, mi) => (
            <li key={m.id}>
              <div className="flex items-center gap-1 rounded-lg bg-muted/60 px-2 py-1.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-white">U{m.order}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.title}</span>
                <button aria-label="Move module up" className="rounded p-1 hover:bg-card disabled:opacity-30" disabled={mi === 0 || pending} onClick={() => { const n = move(modules.map((x) => x.id), m.id, -1); if (n) run(A.reorderModules({ subject_id: subject.id, ids: n })); }}><ChevronUp className="h-4 w-4" /></button>
                <button aria-label="Move module down" className="rounded p-1 hover:bg-card disabled:opacity-30" disabled={mi === modules.length - 1 || pending} onClick={() => { const n = move(modules.map((x) => x.id), m.id, 1); if (n) run(A.reorderModules({ subject_id: subject.id, ids: n })); }}><ChevronDown className="h-4 w-4" /></button>
                <button aria-label="Edit module" className="rounded p-1 hover:bg-card" onClick={() => setModuleDlg({ open: true, mod: m })}><Pencil className="h-4 w-4" /></button>
                <button aria-label="Delete module" className="rounded p-1 text-destructive hover:bg-card" onClick={() => { if (confirm("Delete this module?")) run(A.deleteModule({ id: m.id, subject_id: subject.id }), "Module deleted"); }}><Trash2 className="h-4 w-4" /></button>
              </div>
              <ul className="ml-3 mt-1 space-y-0.5 border-l pl-2">
                {m.chapters.map((c, ci) => (
                  <li key={c.id} className={cn("group flex items-center gap-1 rounded-lg px-2 py-1 text-sm", selected === c.id ? "bg-primary/10 text-primary" : "hover:bg-muted")}>
                    <button className="min-w-0 flex-1 truncate text-left" onClick={() => setSelected(c.id)}>{c.order}. {c.title}</button>
                    <span className="text-[10px] text-muted-foreground">{c.items.length}</span>
                    <button aria-label="Move chapter up" className="rounded p-0.5 opacity-0 group-hover:opacity-100 disabled:opacity-0" disabled={ci === 0} onClick={() => { const n = move(m.chapters.map((x) => x.id), c.id, -1); if (n) run(A.reorderChapters({ subject_id: subject.id, module_id: m.id, ids: n })); }}><ChevronUp className="h-3.5 w-3.5" /></button>
                    <button aria-label="Move chapter down" className="rounded p-0.5 opacity-0 group-hover:opacity-100 disabled:opacity-0" disabled={ci === m.chapters.length - 1} onClick={() => { const n = move(m.chapters.map((x) => x.id), c.id, 1); if (n) run(A.reorderChapters({ subject_id: subject.id, module_id: m.id, ids: n })); }}><ChevronDown className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
                <li><button className="flex items-center gap-1 px-2 py-1 text-xs text-primary hover:underline" onClick={() => setChapterDlg({ open: true, moduleId: m.id })}><Plus className="h-3.5 w-3.5" /> Add chapter</button></li>
              </ul>
            </li>
          ))}
        </ol>
      </aside>

      {/* Chapter panel */}
      <section className="min-w-0">
        {!chapter ? (
          <EmptyState icon={BookOpen} title="Select a chapter" description="Pick a chapter on the left to manage its content, checkpoints and unlock rules." />
        ) : (
          <div className="space-y-4">
            <div className="ssu-card flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">U{chapter.moduleOrder} · {chapter.moduleTitle}</div>
                <h2 className="truncate font-display text-xl font-semibold">{chapter.title}</h2>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                  <Badge variant="muted">{chapter.estimated_hours} h</Badge>
                  <Badge variant={chapter.unlock_rule === "none" ? "success" : "gold"}>{chapter.unlock_rule === "none" ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />} {UNLOCK.find((u) => u.v === chapter.unlock_rule)?.l}</Badge>
                  {chapter.prerequisite_chapter_id ? <Badge variant="outline">Requires: {allChapters.find((c) => c.id === chapter.prerequisite_chapter_id)?.title ?? "—"}</Badge> : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setChapterDlg({ open: true, moduleId: undefined, ch: chapter })}><Pencil /> Rules</Button>
                <Button size="sm" variant="outline" onClick={() => setUnlockOpen(true)}><Unlock /> Unlock for student</Button>
                <Button size="sm" variant="destructive" onClick={() => { if (confirm("Delete this chapter?")) run(A.deleteChapter({ id: chapter.id, subject_id: subject.id }), "Chapter deleted", () => setSelected(null)); }} aria-label="Delete chapter"><Trash2 /></Button>
                <Button size="sm" variant="outline" onClick={() => setLiveOpen(true)}><CalendarPlus /> Live class</Button>
                <Button size="sm" variant="gold" onClick={() => setItemDlg({ open: true })}><Plus /> Content</Button>
              </div>
            </div>

            <div className="ssu-card p-4" data-testid="chapter-live-classes">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Video className="h-4 w-4 text-primary" /> Live classes for this chapter</div>
              {liveForChapter.length === 0 ? (
                <p className="text-sm text-muted-foreground">None scheduled. Use <strong>Live class</strong> to schedule one; students of the batch are notified and see it on the chapter page.</p>
              ) : (
                <ul className="space-y-1.5">
                  {liveForChapter.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                      <span className="font-medium">{l.title}</span>
                      <span className="text-muted-foreground">{fmtDateTime(l.starts_at)} · {Math.round((Date.parse(l.ends_at) - Date.parse(l.starts_at)) / 60000)} min · {l.batch}</span>
                      {l.status === "cancelled" ? <Badge variant="destructive">Cancelled</Badge> : <Badge variant="success">{l.status}</Badge>}
                      {l.join_url && l.status !== "cancelled" ? <a href={l.join_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">Teams link</a> : null}
                      {l.status === "scheduled" ? <Button size="sm" variant="ghost" className="ml-auto text-destructive" onClick={() => { if (confirm("Cancel this live class? Students are notified.")) run(A.cancelChapterLiveClass({ id: l.id, subject_id: subject.id }), "Live class cancelled"); }}><XCircle /> Cancel</Button> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {chapter.items.length === 0 ? (
              <EmptyState icon={FileVideo} title="No content yet" description={`Add videos, PDFs, SCORM packages or readings. Names must follow U${chapter.moduleOrder}-<Topic>-01.`} action={<Button variant="gold" size="sm" onClick={() => setItemDlg({ open: true })}><Plus /> Add content</Button>} />
            ) : (
              <ul className="space-y-2">
                {chapter.items.map((it, ii) => {
                  const Icon = TYPE_ICON[it.type] ?? FileText;
                  const cps = chapter.checkpoints.filter((q) => q.content_item_id === it.id);
                  return (
                    <li key={it.id} className="ssu-card p-4">
                      <div className="flex flex-wrap items-start gap-3">
                        <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", it.published_at ? "bg-green/10 text-green" : "bg-muted text-muted-foreground")}><Icon className="h-5 w-5" /></div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold">{it.title}</span>
                            <Badge variant="muted">{it.type}</Badge>
                            <Badge variant="outline">v{it.version}</Badge>
                            {it.published_at ? <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Published</Badge> : <Badge variant="gold">Draft</Badge>}
                            
                            {cps.length ? <Badge variant="default"><ListChecks className="h-3 w-3" /> {cps.length} checkpoint{cps.length > 1 ? "s" : ""}</Badge> : null}
                          </div>
                          <div className="mt-1 truncate text-xs text-muted-foreground">
                            {it.primary_url ? <span>Primary: {it.primary_url}</span> : it.file_ref ? <span>File: {it.file_ref}</span> : it.type === "reading" && it.transcript ? <span>Text note · {it.transcript.trim().split(/\s+/).length} words</span> : <span className="text-destructive">No source yet</span>}
                            {it.backup_url ? <span> · Backup: {it.backup_url}</span> : null}
                            {it.duration_seconds ? <span> · {Math.round(it.duration_seconds / 60)} min</span> : null}
                            {it.video_index.length ? <span> · {it.video_index.length} index marks</span> : null}
                          </div>
                          {cps.length ? (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {cps.map((q) => <span key={q.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{fmtT(q.video_timestamp)} · {q.title} <button aria-label="Edit checkpoint" onClick={() => setEditCp(q.id)} className="font-semibold underline">Edit</button> <button aria-label="Remove checkpoint" onClick={() => run(A.deleteCheckpoint({ id: q.id, subject_id: subject.id }), "Checkpoint removed")} className="hover:text-destructive">×</button></span>)}
                            </div>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={ii === 0} onClick={() => { const n = move(chapter.items.map((x) => x.id), it.id, -1); if (n) run(A.reorderContent({ chapter_id: chapter.id, ids: n })); }}><ChevronUp /></Button>
                          <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={ii === chapter.items.length - 1} onClick={() => { const n = move(chapter.items.map((x) => x.id), it.id, 1); if (n) run(A.reorderContent({ chapter_id: chapter.id, ids: n })); }}><ChevronDown /></Button>
                          <Button size="sm" variant="outline" onClick={() => setItemDlg({ open: true, item: it })}><Pencil /> Edit</Button>
                          <Button size="sm" variant="outline" onClick={() => setVersionsFor(it)}><History /> Versions</Button>
                          {it.type === "video" ? <Button size="sm" variant="outline" onClick={() => setCheckpointFor(it)}><ListChecks /> Checkpoint</Button> : null}
                          <Button size="sm" variant={it.published_at ? "secondary" : "success"} loading={pending} onClick={() => run(A.publishContent({ id: it.id, publish: !it.published_at }), it.published_at ? "Unpublished" : "Published")}>{it.published_at ? <><EyeOff /> Unpublish</> : <><Eye /> Publish</>}</Button>
                          <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label="Delete content" onClick={() => { if (confirm("Delete this content item? (soft delete)")) run(A.deleteContent({ id: it.id }), "Deleted"); }}><Trash2 /></Button>
                        </div>
                      </div>
                      {it.type === "video" ? (
                        <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                          <Button size="sm" variant="outline" loading={pending} onClick={() => run(A.pushVideoToHost({ id: it.id, target: "primary" }), "Pushed to primary host")}><CloudUpload /> Push to primary host</Button>
                          <Button size="sm" variant="outline" loading={pending} onClick={() => run(A.pushVideoToHost({ id: it.id, target: "backup" }), "Pushed to backup host")}><CloudUpload /> Push to backup host</Button>
                          <span className="self-center text-xs text-muted-foreground">Mirrors the source to both hosts via the video adapters and fills the URLs.</span>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Dialogs */}
      <ModuleDialog state={moduleDlg} onClose={() => setModuleDlg({ open: false })} subjectId={subject.id} />
      <ChapterDialog state={chapterDlg} onClose={() => setChapterDlg({ open: false })} subjectId={subject.id} chapters={allChapters} />
      {chapter ? <ContentDialog state={itemDlg} onClose={() => setItemDlg({ open: false })} subjectId={subject.id} chapter={chapter} downloadDefault={!!data.downloadDefault} /> : null}
      <VersionsDialog item={versionsFor} onClose={() => setVersionsFor(null)} />
      {chapter ? <CheckpointDialog item={checkpointFor} chapter={chapter} questions={data.questions} onClose={() => setCheckpointFor(null)} /> : null}
      <EditCheckpointDialog id={editCp} subjectId={subject.id} onClose={() => setEditCp(null)} />
      {chapter ? <UnlockDialog open={unlockOpen} chapter={chapter} students={data.students} onClose={() => setUnlockOpen(false)} /> : null}
      {chapter ? <LiveClassDialog open={liveOpen} onClose={() => setLiveOpen(false)} subjectId={subject.id} chapter={chapter} batchSemesters={data.batchSemesters ?? []} /> : null}
    </div>
  );
}

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/* ---------------- Module dialog ---------------- */
function ModuleDialog({ state, onClose, subjectId }: { state: { open: boolean; mod?: CMModule }; onClose: () => void; subjectId: string }) {
  const { pending, run } = useAction();
  const [title, setTitle] = React.useState(""); const [desc, setDesc] = React.useState("");
  React.useEffect(() => { setTitle(state.mod?.title ?? ""); setDesc(state.mod?.description ?? ""); }, [state]);
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={state.mod ? "Rename module" : "New module (unit)"}>
        <Field label="Title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Unit 1: Foundations" /></Field>
        <Field label="Description"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <Button loading={pending} onClick={() => run(state.mod ? A.updateModule({ id: state.mod.id, subject_id: subjectId, title, description: desc }) : A.createModule({ subject_id: subjectId, title, description: desc }), "Saved", onClose)}>Save</Button>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Chapter dialog ---------------- */
function ChapterDialog({ state, onClose, subjectId, chapters }: { state: { open: boolean; moduleId?: string; ch?: CMChapter }; onClose: () => void; subjectId: string; chapters: (CMChapter & { moduleTitle: string })[] }) {
  const { pending, run } = useAction();
  const [f, setF] = React.useState({ title: "", estimated_hours: 2, prerequisite_chapter_id: "", unlock_rule: "prev_quiz_passed", count: 1 });
  React.useEffect(() => { setF({ title: state.ch?.title ?? "", estimated_hours: state.ch?.estimated_hours ?? 2, prerequisite_chapter_id: state.ch?.prerequisite_chapter_id ?? "", unlock_rule: state.ch?.unlock_rule ?? "prev_quiz_passed", count: 1 }); }, [state]);
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={state.ch ? "Chapter settings" : "New chapter"} description="Prerequisites and unlock rules drive adaptive release for students.">
        <Field label="Title" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Estimated hours"><Input type="number" min={0} step={0.5} value={f.estimated_hours} onChange={(e) => setF({ ...f, estimated_hours: Number(e.target.value) })} /></Field>
        {!state.ch ? <Field label="Number of chapters to add" hint={f.count > 1 ? `Creates "${f.title || "Chapter"} 1" … "${f.title || "Chapter"} ${f.count}", each unlocked by passing the previous chapter's quiz. Rename them later.` : "Enter more than 1 to create several chapters at once."}><Input type="number" min={1} max={30} value={f.count} onChange={(e) => setF({ ...f, count: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} /></Field> : null}
        {state.ch ? (
          <>
            <Field label="Prerequisite chapter" hint="Students must satisfy the unlock rule on this chapter first.">
              <Select value={f.prerequisite_chapter_id} onChange={(e) => setF({ ...f, prerequisite_chapter_id: e.target.value })}>
                <option value="">None</option>
                {chapters.filter((c) => c.id !== state.ch?.id).map((c) => <option key={c.id} value={c.id}>{c.moduleTitle} › {c.title}</option>)}
              </Select>
            </Field>
            <Field label="Unlock rule">
              <Select value={f.unlock_rule} onChange={(e) => setF({ ...f, unlock_rule: e.target.value })}>{UNLOCK.map((u) => <option key={u.v} value={u.v}>{u.l}</option>)}</Select>
            </Field>
          </>
        ) : null}
        <Button loading={pending} onClick={() => run<unknown>(state.ch ? A.updateChapter({ id: state.ch.id, subject_id: subjectId, title: f.title, estimated_hours: f.estimated_hours, prerequisite_chapter_id: f.prerequisite_chapter_id || null, unlock_rule: { type: f.unlock_rule } }) : f.count > 1 ? A.createChapters({ module_id: state.moduleId, subject_id: subjectId, title: f.title || "Chapter", count: f.count, estimated_hours: f.estimated_hours }) : A.createChapter({ module_id: state.moduleId, subject_id: subjectId, title: f.title, estimated_hours: f.estimated_hours }), f.count > 1 ? `${f.count} chapters added` : "Saved", onClose)}>Save</Button>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Live class dialog ---------------- */
function LiveClassDialog({ open, onClose, subjectId, chapter, batchSemesters }: { open: boolean; onClose: () => void; subjectId: string; chapter: CMChapter; batchSemesters: { id: string; label: string }[] }) {
  const { pending, run } = useAction();
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const [f, setF] = React.useState({ title: "", date: tomorrow, time: "18:00", duration_minutes: 60, batch_semester_id: batchSemesters[0]?.id ?? "" });
  React.useEffect(() => { if (open) setF((x) => ({ ...x, title: `Live class: ${chapter.title}`, batch_semester_id: x.batch_semester_id || batchSemesters[0]?.id || "" })); }, [open, chapter.title, batchSemesters]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Schedule a live class" description="Creates the class with a Teams link and notifies the students of the batch. Times are IST.">
        {batchSemesters.length === 0 ? <p className="rounded-lg bg-gold/15 p-3 text-sm">No batch is running this subject&apos;s semester yet. Create the batch semester under Batches first.</p> : null}
        <Field label="Title" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Batch" required><Select value={f.batch_semester_id} onChange={(e) => setF({ ...f, batch_semester_id: e.target.value })}>{batchSemesters.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date" required><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Start (IST)" required><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
          <Field label="Minutes" required><Input type="number" min={15} max={300} step={15} value={f.duration_minutes} onChange={(e) => setF({ ...f, duration_minutes: Number(e.target.value) })} /></Field>
        </div>
        <Button loading={pending} disabled={!f.batch_semester_id || f.title.trim().length < 3} onClick={() => run(A.scheduleChapterLiveClass({ ...f, subject_id: subjectId, chapter_id: chapter.id }), "Live class scheduled", onClose)}><CalendarPlus /> Schedule</Button>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Content dialog ---------------- */
function ContentDialog({ state, onClose, subjectId, chapter, downloadDefault = false }: { state: { open: boolean; item?: CMItem }; onClose: () => void; subjectId: string; chapter: CMChapter & { moduleOrder: number }; downloadDefault?: boolean }) {
  const { pending, run } = useAction();
  // New items start with the platform default (admin → Settings → Limits → downloadable by default).
  const blank = { type: "video", title: "", primary_url: "", backup_url: "", file_ref: "", is_downloadable: downloadDefault, duration_seconds: "", transcript: "", change_note: "" };
  const [f, setF] = React.useState(blank);
  const [index, setIndex] = React.useState<{ t: number; label: string }[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [scorm, setScorm] = React.useState<{ title?: string; launch?: string; items?: { title: string }[] } | null>(null);
  React.useEffect(() => {
    const it = state.item;
    setF(it ? { type: it.type, title: it.title, primary_url: it.primary_url ?? "", backup_url: it.backup_url ?? "", file_ref: it.file_ref ?? "", is_downloadable: it.is_downloadable, duration_seconds: it.duration_seconds?.toString() ?? "", transcript: it.transcript ?? "", change_note: "" } : blank);
    setIndex(it?.video_index ?? []); setScorm(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const valid = validContentName(f.title);
  const suggest = () => {
    const topic = chapter.title.replace(/-/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "Topic";
    const seq = String((state.item ? state.item.order : chapter.items.length + 1)).padStart(2, "0");
    setF({ ...f, title: `U${chapter.moduleOrder}-${topic}-${seq}` });
  };
  async function upload(file: File, manifest?: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.set("file", file); fd.set("subjectId", subjectId); fd.set("chapterId", chapter.id);
      if (manifest) fd.set("manifest", manifest);
      const res = await fetch("/api/faculty/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      setF((x) => ({ ...x, file_ref: json.path, primary_url: x.primary_url || (f.type === "video" || f.type === "audio" ? "" : json.signedUrl ?? "") }));
      if (json.manifest) setScorm(json.manifest);
      toast.success("Uploaded to Storage");
    } catch (e) { toast.error((e as Error).message); } finally { setUploading(false); }
  }
  const payload = { ...f, chapter_id: chapter.id, subject_id: subjectId, primary_url: f.primary_url || null, backup_url: f.backup_url || null, file_ref: f.file_ref || null, duration_seconds: f.duration_seconds ? Number(f.duration_seconds) : null, transcript: f.transcript || null, video_index: index };
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={state.item ? `Edit content (v${state.item.version})` : "Add content"} description="Every save creates a new version you can roll back to.">
        <Tabs defaultValue="basics">
          <TabsList><TabsTrigger value="basics">Basics</TabsTrigger><TabsTrigger value="source">Source & upload</TabsTrigger><TabsTrigger value="index">{f.type === "reading" ? "Video index" : "Video index & transcript"}</TabsTrigger></TabsList>
          <TabsContent value="basics" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type" required><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{t.toUpperCase()}</option>)}</Select></Field>
              <Field label="Duration (seconds)"><Input type="number" min={0} value={f.duration_seconds} onChange={(e) => setF({ ...f, duration_seconds: e.target.value })} /></Field>
            </div>
            <Field label="Title (naming convention)" required error={f.title && !valid ? "Must match U<unit>-<Topic>-<2-digit seq>, e.g. U1-Introduction to Marketing-01" : undefined} hint={valid ? "Looks good: Unit-Topic-Sequence" : "Format: U<unit>-<Topic>-<Sequence 2 digits>"}>
              <div className="flex gap-2">
                <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={`U${chapter.moduleOrder}-${chapter.title}-01`} className={cn(f.title && (valid ? "border-green" : "border-destructive"))} />
                <Button type="button" variant="outline" onClick={suggest} aria-label="Auto-suggest name"><Wand2 /> Suggest</Button>
              </div>
            </Field>
            <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">Learners read and watch material inside the portal only; downloads are disabled for every item (video transcripts excepted). Upload readable material as PDF. Google Drive links are streamed without revealing the link.</p>
            {f.type === "reading" ? (
              <Field label="Text (shown to students on the chapter page)" hint="Markdown supported: # heading, **bold**, - lists, [link](https://…). A text note can be published without a file.">
                <Textarea rows={12} value={f.transcript} onChange={(e) => setF({ ...f, transcript: e.target.value })} placeholder={"# Key ideas\n\nWrite the lesson text here…"} />
              </Field>
            ) : null}
            {state.item ? <Field label="Change note" required><Input value={f.change_note} onChange={(e) => setF({ ...f, change_note: e.target.value })} placeholder="What changed in this version?" /></Field> : null}
          </TabsContent>
          <TabsContent value="source" className="space-y-3">
            <Field label={f.type === "video" ? "Primary video URL (cloud host)" : "URL"}><Input value={f.primary_url} onChange={(e) => setF({ ...f, primary_url: e.target.value })} placeholder="https://…" /></Field>
            {f.type === "video" || f.type === "audio" ? <Field label="Backup video URL (alternate host)"><Input value={f.backup_url} onChange={(e) => setF({ ...f, backup_url: e.target.value })} placeholder="https://youtube.com/…" /></Field> : null}
            <div className="rounded-lg border border-dashed p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-medium"><Upload className="h-4 w-4" /> Upload to Storage (bucket <code>content</code>)</div>
              <input type="file" aria-label="Upload file" disabled={uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); }} className="text-sm" />
              {f.type === "scorm" ? <div className="mt-2 text-xs text-muted-foreground">SCORM: upload the .zip, then optionally its <code>imsmanifest.xml</code> to parse the launch file: <input type="file" accept=".xml" aria-label="Upload imsmanifest.xml" onChange={(e) => { const m = e.target.files?.[0]; if (m && f.file_ref) { const fd = new FormData(); fd.set("manifest", m); fd.set("subjectId", subjectId); fd.set("chapterId", chapter.id); fd.set("manifestOnly", "1"); setUploading(true); fetch("/api/faculty/upload", { method: "POST", body: fd }).then((r) => r.json()).then((j) => { if (j.manifest) { setScorm(j.manifest); toast.success("Manifest parsed"); } else toast.error(j.error ?? "Parse failed"); }).finally(() => setUploading(false)); } else toast.error("Upload the package first"); }} /></div> : null}
              {f.file_ref ? <div className="mt-2 flex items-center gap-2 text-xs"><CheckCircle2 className="h-4 w-4 text-green" /> <span className="font-mono">{f.file_ref}</span> <button className="text-primary underline" onClick={() => A.signedContentUrl({ file_ref: f.file_ref }).then((r) => r.ok && r.data && window.open(r.data.url, "_blank"))}>Preview</button></div> : null}
              {uploading ? <div className="mt-2 text-xs text-muted-foreground">Uploading…</div> : null}
              {scorm ? <div className="mt-2 rounded-md bg-muted p-2 text-xs"><div className="font-semibold">SCORM manifest</div><div>Title: {scorm.title ?? "—"} · Launch: {scorm.launch ?? "—"} · {scorm.items?.length ?? 0} items</div></div> : null}
            </div>
            {f.type === "video" ? <p className="flex items-center gap-1 text-xs text-muted-foreground"><AlertCircle className="h-3.5 w-3.5" /> After saving, use “Push to primary / backup host” to mirror the uploaded file to both hosts.</p> : null}
          </TabsContent>
          <TabsContent value="index" className="space-y-3">
            <div>
              <div className="mb-1 text-sm font-medium">Video index (chapter marks)</div>
              <ul className="space-y-1">
                {index.map((m, i) => (
                  <li key={i} className="flex gap-2">
                    <Input type="number" min={0} className="w-28" aria-label="Seconds" value={m.t} onChange={(e) => setIndex(index.map((x, j) => j === i ? { ...x, t: Number(e.target.value) } : x))} />
                    <Input aria-label="Label" value={m.label} onChange={(e) => setIndex(index.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
                    <Button size="icon" variant="ghost" aria-label="Remove mark" onClick={() => setIndex(index.filter((_, j) => j !== i))}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => setIndex([...index, { t: index.length ? index[index.length - 1].t + 60 : 0, label: "" }])}><Plus /> Add mark</Button>
            </div>
            {f.type !== "reading" ? <Field label="Transcript"><Textarea rows={6} value={f.transcript} onChange={(e) => setF({ ...f, transcript: e.target.value })} /></Field> : <p className="text-sm text-muted-foreground">Text notes have no video index; edit the text on the Basics tab.</p>}
          </TabsContent>
        </Tabs>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={pending} disabled={!valid || uploading} onClick={() => run<unknown>((state.item ? A.updateContent({ ...payload, id: state.item.id, change_note: f.change_note }) : A.createContent(payload)) as Promise<{ ok: true; data?: unknown } | { ok: false; error: string }>, state.item ? "New version saved" : "Content added", onClose)}>{state.item ? "Save as new version" : "Add content"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Versions dialog ---------------- */
function VersionsDialog({ item, onClose }: { item: CMItem | null; onClose: () => void }) {
  const { pending, run } = useAction();
  const [rows, setRows] = React.useState<{ id: string; version: number; file_ref: string | null; primary_url: string | null; backup_url: string | null; change_note: string | null; created_at: string; changed_by_name: string }[] | null>(null);
  React.useEffect(() => { if (item) { setRows(null); A.listVersions({ id: item.id }).then((r) => setRows(r.ok ? r.data ?? [] : [])); } }, [item]);
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Version history" description={item?.title}>
        {!rows ? <div className="text-sm text-muted-foreground">Loading…</div> : rows.length === 0 ? <EmptyState icon={History} title="No versions" /> : (
          <ol className="space-y-2">
            {rows.map((v) => (
              <li key={v.id} className={cn("flex flex-wrap items-center gap-3 rounded-lg border p-3", v.version === item?.version && "border-primary bg-primary/5")}>
                <Badge variant={v.version === item?.version ? "default" : "outline"}>v{v.version}</Badge>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="font-medium">{v.change_note ?? "—"}</div>
                  <div className="truncate text-xs text-muted-foreground">{fmtDateTime(v.created_at)} · {v.changed_by_name || "—"} · {v.primary_url ?? v.file_ref ?? "no source"}</div>
                </div>
                {v.version !== item?.version ? <Button size="sm" variant="outline" loading={pending} onClick={() => run(A.rollbackContent({ id: item!.id, version_id: v.id }), `Rolled back to v${v.version}`, onClose)}><RotateCcw /> Rollback</Button> : <Badge variant="success">Current</Badge>}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Checkpoint dialog ---------------- */
function CheckpointDialog({ item, chapter, questions, onClose }: { item: CMItem | null; chapter: CMChapter; questions: CMData["questions"]; onClose: () => void }) {
  const { pending, run } = useAction();
  const [f, setF] = React.useState({ title: "", t: 60, pass: 40 });
  const [sel, setSel] = React.useState<string[]>([]);
  const [onlyChapter, setOnlyChapter] = React.useState(true);
  React.useEffect(() => { setF({ title: "Checkpoint", t: 60, pass: 40 }); setSel([]); }, [item]);
  const pool = questions.filter((q) => ["mcq", "true_false", "short", "match"].includes(q.type) && (!onlyChapter || q.chapter_id === chapter.id));
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="In-video quiz checkpoint" description="The player pauses at the timestamp and shows these questions.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Timestamp (seconds)"><Input type="number" min={0} value={f.t} onChange={(e) => setF({ ...f, t: Number(e.target.value) })} /></Field>
          <Field label="Pass %"><Input type="number" min={0} max={100} value={f.pass} onChange={(e) => setF({ ...f, pass: Number(e.target.value) })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={onlyChapter} onCheckedChange={(v) => setOnlyChapter(!!v)} /> Only questions tagged to this chapter</label>
        <div className="max-h-64 overflow-y-auto rounded-lg border">
          {pool.length === 0 ? <div className="p-4 text-sm text-muted-foreground">No objective questions available. Add some in the Question Bank.</div> : pool.map((q) => (
            <label key={q.id} className="flex cursor-pointer items-start gap-2 border-b p-2 text-sm last:border-0 hover:bg-muted/50">
              <Checkbox checked={sel.includes(q.id)} onCheckedChange={(v) => setSel(v ? [...sel, q.id] : sel.filter((x) => x !== q.id))} />
              <span className="min-w-0 flex-1"><Badge variant="muted" className="mr-1">{q.type}</Badge><Badge variant="outline" className="mr-1">{q.difficulty}</Badge>{q.text}</span>
            </label>
          ))}
        </div>
        <Button loading={pending} disabled={sel.length === 0} onClick={() => run(A.createCheckpoint({ content_item_id: item!.id, title: f.title, video_timestamp: f.t, question_ids: sel, pass_percent: f.pass }), "Checkpoint added", onClose)}>Add checkpoint ({sel.length})</Button>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Edit checkpoint (time + default question) ---------------- */
function EditCheckpointDialog({ id, subjectId, onClose }: { id: string | null; subjectId: string; onClose: () => void }) {
  const { pending, run } = useAction();
  const [d, setD] = React.useState<A.CheckpointDetail | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    setD(null); setErr(null);
    if (id) void A.getCheckpoint({ id }).then((r) => (r.ok && r.data ? setD(r.data) : setErr(r.ok ? "Not found" : r.error)));
  }, [id]);
  const q = d?.question ?? null;
  const setQ = (patch: Partial<NonNullable<A.CheckpointDetail["question"]>>) => d && q && setD({ ...d, question: { ...q, ...patch } });
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Edit in-video checkpoint" description="The video pauses at this time and shows the question. New videos get a default checkpoint; change it here.">
        {err ? <p className="text-sm text-destructive">{err}</p> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Title"><Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
              <Field label="Pause at (mm:ss)" hint={`${d.video_timestamp} s`}><Input value={fmtT(d.video_timestamp)} onChange={(e) => { const [m, sec] = e.target.value.split(":").map(Number); if (!Number.isNaN(m)) setD({ ...d, video_timestamp: (m || 0) * 60 + (sec || 0) }); }} /></Field>
              <Field label="Pass %" hint="0 = reflection only"><Input type="number" min={0} max={100} value={d.pass_percent} onChange={(e) => setD({ ...d, pass_percent: Number(e.target.value) })} /></Field>
            </div>
            {q ? (
              <div className="space-y-2 rounded-lg border p-3">
                <Field label="Question"><Textarea rows={2} value={q.text} onChange={(e) => setQ({ text: e.target.value })} /></Field>
                {q.options.map((o, i) => (
                  <div key={o.id} className="flex items-center gap-2">
                    <input type="radio" name="cp-correct" aria-label={`Option ${o.id} is correct`} checked={q.correct === o.id} onChange={() => setQ({ correct: o.id })} />
                    <span className="w-5 text-xs font-bold uppercase">{o.id}</span>
                    <Input value={o.text} onChange={(e) => setQ({ options: q.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Select the radio button next to the correct option.</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">This checkpoint uses questions from the question bank; edit them in Question Bank.</p>}
            <Button loading={pending} onClick={() => run(A.updateCheckpoint({ id: d.id, subject_id: subjectId, title: d.title, video_timestamp: d.video_timestamp, pass_percent: d.pass_percent, question: q }), "Checkpoint saved", onClose)}>Save checkpoint</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Unlock dialog ---------------- */
function UnlockDialog({ open, chapter, students, onClose }: { open: boolean; chapter: CMChapter; students: CMData["students"]; onClose: () => void }) {
  const { pending, run } = useAction();
  const [student, setStudent] = React.useState(""); const [reason, setReason] = React.useState(""); const [q, setQ] = React.useState("");
  const list = students.filter((s) => !q || `${s.full_name} ${s.email ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Unlock “${chapter.title}” for a student`} description="Overrides the prerequisite / unlock rule for one learner. The student is notified.">
        <Field label="Find student"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" /></Field>
        <Field label="Student" required><Select value={student} onChange={(e) => setStudent(e.target.value)}><option value="">Select…</option>{list.map((s) => <option key={s.id} value={s.id}>{s.full_name} {s.email ? `(${s.email})` : ""}</option>)}</Select></Field>
        <Field label="Reason" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Transferred from previous batch; completed equivalent module" /></Field>
        <Button loading={pending} disabled={!student || reason.length < 3} onClick={() => run(A.unlockChapterForStudent({ chapter_id: chapter.id, student_id: student, reason }), "Chapter unlocked", onClose)}><Unlock /> Unlock</Button>
      </DialogContent>
    </Dialog>
  );
}
