import Link from "next/link";
import { ListChecks, Plus, Video, Shuffle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton, StatCard } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/utils";

export default async function QuizzesPage({ searchParams }: PageProps<"/faculty/quizzes">) {
  const sp = await searchParams;
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const subject = typeof sp.subject === "string" ? sp.subject : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";

  const { data: quizzes } = ids.length ? await supabase.from("quizzes").select("id, title, subject_id, chapter_id, published, is_embedded_in_video, randomise, attempts_allowed, pass_percent, question_ids, selection_rules, created_at, chapter:chapters(title, module:modules(subject_id))").or(`subject_id.in.(${ids.join(",")}),chapter_id.not.is.null`).order("created_at", { ascending: false }).limit(500) : { data: [] as never[] };
  const rows = (quizzes ?? []).map((x) => ({ ...x, sid: x.subject_id ?? x.chapter?.module?.subject_id ?? "" })).filter((x) => ids.includes(x.sid) && (!subject || x.sid === subject) && (!status || (status === "published" ? x.published : !x.published)) && (!q || x.title.toLowerCase().includes(q)));
  const { data: attempts } = rows.length ? await supabase.from("quiz_attempts").select("quiz_id, passed").in("quiz_id", rows.map((r) => r.id)).not("submitted_at", "is", null).limit(10000) : { data: [] as never[] };
  const stats = new Map<string, { n: number; pass: number }>();
  (attempts ?? []).forEach((a) => { const s = stats.get(a.quiz_id) ?? { n: 0, pass: 0 }; s.n++; if (a.passed) s.pass++; stats.set(a.quiz_id, s); });
  const subjName = new Map(subjects.map((s) => [s.id, s.code]));

  return (
    <div>
      <PageHeader title="Quizzes" subtitle="Auto-graded chapter and subject quizzes, including in-video checkpoints." icon={ListChecks} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Quizzes" }]} actions={<LinkButton href="/faculty/quizzes/new" variant="gold"><Plus /> New quiz</LinkButton>} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Quizzes" value={rows.length} icon={ListChecks} />
        <StatCard label="Published" value={rows.filter((r) => r.published).length} icon={ListChecks} tone="green" />
        <StatCard label="Attempts" value={attempts?.length ?? 0} icon={Shuffle} tone="gold" />
      </div>
      <form className="ssu-card mb-4 flex flex-wrap items-end gap-2 p-3">
        <Select name="subject" defaultValue={subject} aria-label="Subject" className="w-auto min-w-40"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select>
        <Select name="status" defaultValue={status} aria-label="Status" className="w-auto"><option value="">All</option><option value="published">Published</option><option value="draft">Draft</option></Select>
        <Input name="q" defaultValue={q} placeholder="Search title" aria-label="Search" className="w-auto" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title="No quizzes yet" description="Build a quiz from selection rules or hand-picked questions." action={<LinkButton href="/faculty/quizzes/new" variant="gold"><Plus /> New quiz</LinkButton>} />
      ) : (
        <Table>
          <THead><TR><TH>Title</TH><TH>Subject · Chapter</TH><TH>Mode</TH><TH>Attempts</TH><TH>Pass rate</TH><TH>Status</TH><TH>Created</TH></TR></THead>
          <TBody>
            {rows.map((r) => {
              const s = stats.get(r.id);
              const rules = r.selection_rules as { count?: number };
              return (
                <TR key={r.id}>
                  <TD><Link href={`/faculty/quizzes/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link>{r.is_embedded_in_video ? <Badge variant="muted" className="ml-2"><Video className="h-3 w-3" /> in-video</Badge> : null}</TD>
                  <TD className="text-xs text-muted-foreground">{subjName.get(r.sid)} · {r.chapter?.title ?? "Subject-wide"}</TD>
                  <TD className="text-xs">{(r.question_ids ?? []).length ? `${r.question_ids!.length} picked` : `${rules.count ?? "?"} by rules`}{r.randomise ? " · random" : ""}</TD>
                  <TD>{s?.n ?? 0}</TD>
                  <TD>{s?.n ? `${Math.round((s.pass / s.n) * 100)}%` : "—"}</TD>
                  <TD>{r.published ? <Badge variant="success">Published</Badge> : <Badge variant="gold">Draft</Badge>}</TD>
                  <TD className="text-xs text-muted-foreground">{fmtDate(r.created_at)}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
