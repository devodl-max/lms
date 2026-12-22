import Link from "next/link";
import type { DirectoryRow } from "@/lib/directory";
import { MessageSquare, Plus, Star, Lock, ThumbsUp, MessagesSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Avatar } from "@/components/ui/primitives";
import { cn, fromNow } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { SubmitButton } from "../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../_components/misc";
import { createThread } from "./actions";

export default async function ForumsPage({ searchParams }: PageProps<"/student/forums">) {
  const sp = await searchParams;
  const { enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const filter = typeof sp.subject === "string" ? sp.subject : "";
  const openNew = sp.new === "1";
  const [{ data: subjects }, { data: semesters }] = await Promise.all([
    enrolment ? supabase.from("subjects").select("id, code, name, semester_id").eq("program_id", enrolment.program_id).order("code") : Promise.resolve({ data: [] as { id: string; code: string; name: string; semester_id: string }[] }),
    enrolment ? supabase.from("semesters").select("id, number").eq("program_id", enrolment.program_id) : Promise.resolve({ data: [] as { id: string; number: number }[] }),
  ]);
  const semNo = new Map((semesters ?? []).map((s) => [s.id, s.number] as const));
  const mySubjects = (subjects ?? []).filter((s) => (semNo.get(s.semester_id) ?? 99) <= (enrolment?.current_semester ?? 0));
  let q = supabase.from("forum_threads").select("id, title, body, subject_id, group_id, author_id, pinned, locked, likes, reply_count, updated_at").not("subject_id", "is", null).order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(100);
  if (filter) q = q.eq("subject_id", filter);
  const { data: threads } = await q;
  const authorIds = Array.from(new Set((threads ?? []).map((t) => t.author_id)));
  const { data: authors } = authorIds.length ? await supabase.from("directory").select("id, full_name, photo_url, roles").in("id", authorIds).overrideTypes<DirectoryRow[], { merge: false }>() : { data: [] as { id: string; full_name: string; photo_url: string | null; roles: string[] }[] };
  const auth = new Map((authors ?? []).map((a) => [a.id, a] as const));
  const subj = new Map(mySubjects.map((s) => [s.id, s] as const));
  const { data: modRows } = mySubjects.length ? await supabase.from("modules").select("id, title, order, subject_id").in("subject_id", mySubjects.map((s) => s.id)).order("order") : { data: [] as { id: string; title: string; order: number; subject_id: string }[] };

  return (
    <div>
      <PageHeader title="Discussion Forum" subtitle="Course-wise forums: ask, answer, learn together. Participation counts towards internal marks." icon={MessageSquare} image="/brand/ssu-iconic-building-wide.webp" />
      {sp.gone === "1" ? <p role="status" data-testid="thread-gone" className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-sm">That discussion has been removed. Here are the current threads.</p> : null}
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            <Link href="/student/forums" className={cn("rounded-full border px-3 py-1 text-xs font-semibold", !filter ? "bg-primary text-white" : "bg-card hover:bg-muted")}>All</Link>
            {mySubjects.map((s) => <Link key={s.id} href={`/student/forums?subject=${s.id}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", filter === s.id ? "bg-primary text-white" : "bg-card hover:bg-muted")}>{s.code}</Link>)}
          </div>
          {(threads ?? []).length === 0 ? <EmptyState icon={MessagesSquare} title="No threads yet" description="Be the first to start a discussion." /> : (
            <div className="space-y-2">
              {(threads ?? []).map((t) => {
                const a = auth.get(t.author_id);
                const staff = (a?.roles ?? []).some((r) => ["faculty", "admin", "super_admin", "mentor"].includes(r));
                return (
                  <Link key={t.id} href={`/student/forums/${t.id}`} className={cn("flex items-start gap-3 rounded-2xl border bg-card p-3 transition-shadow hover:shadow-md", t.pinned && "border-gold/60 bg-gold/5")}>
                    <Avatar src={a?.photo_url} name={a?.full_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {t.pinned ? <Star className="h-4 w-4 fill-gold text-gold" /> : null}
                        <span className="truncate font-semibold">{t.title}</span>
                        {t.locked ? <Lock className="h-3.5 w-3.5 text-muted-foreground" /> : null}
                      </div>
                      <div className="text-xs text-muted-foreground">{subj.get(t.subject_id ?? "")?.code ?? "General"} · {a?.full_name ?? "Member"}{staff ? " (faculty)" : ""} · {fromNow(t.updated_at)}</div>
                      {t.body ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{t.body}</p> : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
                      <Pill><MessageSquare className="h-3 w-3" /> {t.reply_count}</Pill>
                      <Pill><ThumbsUp className="h-3 w-3" /> {t.likes}</Pill>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        <div>
          {!readOnly ? (
            <Card className={cn(openNew && "ring-2 ring-gold")}>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Plus className="h-4 w-4" /> New thread</CardTitle></CardHeader>
              <CardContent>
                <form action={createThread} className="space-y-3">
                  <Field label="Subject" required>
                    <Select name="subject_id" required defaultValue={filter}>
                      <option value="">Choose…</option>
                      {mySubjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Module" hint="Optional: link the thread to a module"><Select name="module_id" defaultValue=""><option value="">Whole subject</option>{mySubjects.filter((s) => !filter || s.id === filter).map((s) => <optgroup key={s.id} label={s.code}>{(modRows ?? []).filter((m) => m.subject_id === s.id).map((m) => <option key={m.id} value={m.id}>{m.order}. {m.title}</option>)}</optgroup>)}</Select></Field>
                  <Field label="Title" required><Input name="title" required maxLength={200} placeholder="What do you want to discuss?" /></Field>
                  <Field label="Details"><Textarea name="body" rows={4} maxLength={5000} placeholder="Add context, what you tried, where you are stuck…" /></Field>
                  <SubmitButton className="w-full"><Plus /> Post thread</SubmitButton>
                </form>
              </CardContent>
            </Card>
          ) : null}
          <Section title="Forum etiquette" className="mt-4">
            <ul className="space-y-1 rounded-2xl border bg-card p-4 text-xs text-muted-foreground">
              <li>• Search before posting; reply in threads.</li>
              <li>• Faculty-pinned replies are highlighted in gold.</li>
              <li>• Be kind; no answers to graded quizzes.</li>
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
