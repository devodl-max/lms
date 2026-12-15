import Link from "next/link";
import { NotebookPen, Plus, Eye, EyeOff, Trash2, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { renderMarkdown } from "@/lib/markdown";
import { cn, fmtDateTime } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { SubmitButton } from "../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../_components/misc";
import { saveJournalEntry, toggleJournalShare, deleteJournalEntry } from "./actions";

export default async function JournalPage({ searchParams }: PageProps<"/student/journal">) {
  const sp = await searchParams;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const filter = typeof sp.subject === "string" ? sp.subject : "";
  const editId = typeof sp.edit === "string" ? sp.edit : "";
  const [{ data: subjects }, { data: semesters }, { data: entries }] = await Promise.all([
    enrolment ? supabase.from("subjects").select("id, code, name, semester_id").eq("program_id", enrolment.program_id).order("code") : Promise.resolve({ data: [] as { id: string; code: string; name: string; semester_id: string }[] }),
    enrolment ? supabase.from("semesters").select("id, number").eq("program_id", enrolment.program_id) : Promise.resolve({ data: [] as { id: string; number: number }[] }),
    supabase.from("journals").select("*").eq("student_id", user.id).order("updated_at", { ascending: false }),
  ]);
  const semNo = new Map((semesters ?? []).map((s) => [s.id, s.number] as const));
  const mySubjects = (subjects ?? []).filter((s) => (semNo.get(s.semester_id) ?? 99) <= (enrolment?.current_semester ?? 0));
  const subj = new Map(mySubjects.map((s) => [s.id, s] as const));
  const list = (entries ?? []).filter((e) => !filter || e.subject_id === filter);
  const editing = editId ? (entries ?? []).find((e) => e.id === editId) : null;

  return (
    <div>
      <PageHeader title="Reflective journal" subtitle="Write what you learnt, what was hard and what you will do next — per subject. Share entries with your faculty when you want feedback." icon={NotebookPen} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            <Link href="/student/journal" className={cn("rounded-full border px-3 py-1 text-xs font-semibold", !filter ? "bg-primary text-white" : "bg-card hover:bg-muted")}>All</Link>
            {mySubjects.map((s) => <Link key={s.id} href={`/student/journal?subject=${s.id}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", filter === s.id ? "bg-primary text-white" : "bg-card hover:bg-muted")}>{s.code}</Link>)}
          </div>
          {list.length === 0 ? <EmptyState icon={NotebookPen} title="No entries yet" description="Reflection helps retention: write a few lines after each chapter." /> : list.map((e) => (
            <Card key={e.id} className={cn(editing?.id === e.id && "ring-2 ring-gold")}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div><CardTitle className="text-base">{e.title}</CardTitle><CardDescription>{subj.get(e.subject_id)?.code ?? "Subject"} · {fmtDateTime(e.updated_at)}</CardDescription></div>
                <div className="flex items-center gap-1">
                  {e.shared_with_faculty ? <Pill tone="green"><Eye className="h-3 w-3" /> Shared</Pill> : <Pill><EyeOff className="h-3 w-3" /> Private</Pill>}
                  {!readOnly ? (
                    <>
                      <form action={toggleJournalShare}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="shared" value={e.shared_with_faculty ? "0" : "1"} /><SubmitButton size="icon-sm" variant="ghost" aria-label={e.shared_with_faculty ? "Make private" : "Share with faculty"}>{e.shared_with_faculty ? <EyeOff /> : <Eye />}</SubmitButton></form>
                      <Button asChild size="icon-sm" variant="ghost" aria-label="Edit"><Link href={`/student/journal?subject=${filter}&edit=${e.id}`}><Pencil /></Link></Button>
                      <form action={deleteJournalEntry}><input type="hidden" name="id" value={e.id} /><SubmitButton size="icon-sm" variant="ghost" aria-label="Delete" className="text-destructive"><Trash2 /></SubmitButton></form>
                    </>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent><div className="text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(e.body) }} /></CardContent>
            </Card>
          ))}
        </div>
        <div>
          {!readOnly ? (
            <Card className="lg:sticky lg:top-20">
              <CardHeader><CardTitle className="flex items-center gap-2 text-base">{editing ? <><Pencil className="h-4 w-4" /> Edit entry</> : <><Plus className="h-4 w-4" /> New entry</>}</CardTitle></CardHeader>
              <CardContent>
                <form action={saveJournalEntry} className="space-y-3" key={editing?.id ?? "new"}>
                  {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
                  <Field label="Subject" required>
                    <Select name="subject_id" required defaultValue={editing?.subject_id ?? filter}>
                      <option value="">Choose…</option>
                      {mySubjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Title" required><Input name="title" required maxLength={200} defaultValue={editing?.title ?? ""} placeholder="Week 3 reflection" /></Field>
                  <Field label="Reflection" required hint="Markdown supported. Prompts: What did I learn? What confused me? What will I do next?"><Textarea name="body" required rows={10} defaultValue={editing?.body ?? ""} /></Field>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared_with_faculty" defaultChecked={editing?.shared_with_faculty ?? true} className="h-4 w-4 rounded border-border" /> Share with faculty & mentor</label>
                  <div className="flex gap-2">
                    <SubmitButton className="flex-1">{editing ? "Save changes" : "Save entry"}</SubmitButton>
                    {editing ? <Button asChild variant="outline"><Link href={`/student/journal?subject=${filter}`}>Cancel</Link></Button> : null}
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
