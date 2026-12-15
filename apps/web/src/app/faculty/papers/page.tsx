import Link from "next/link";
import { FileText, Plus, Lock, Layers } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton, StatCard } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/utils";

export default async function PapersPage({ searchParams }: PageProps<"/faculty/papers">) {
  const sp = await searchParams;
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const subject = typeof sp.subject === "string" ? sp.subject : "";
  const state = typeof sp.state === "string" ? sp.state : "";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  let query = supabase.from("papers").select("id, title, subject_id, set_no, total_marks, locked, question_ids, created_at, subject:subjects(code)").in("subject_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).order("created_at", { ascending: false }).limit(300);
  if (subject) query = query.eq("subject_id", subject);
  if (state === "locked") query = query.eq("locked", true);
  if (state === "draft") query = query.eq("locked", false);
  const { data } = await query;
  const rows = (data ?? []).filter((p) => !q || p.title.toLowerCase().includes(q));

  return (
    <div>
      <PageHeader title="Question Papers" subtitle="Randomised papers from the question bank: sections, difficulty mix, chapter coverage, multiple sets, lock." icon={FileText} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Papers" }]} actions={<LinkButton href="/faculty/papers/new" variant="gold"><Plus /> New paper</LinkButton>} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Papers" value={rows.length} icon={FileText} />
        <StatCard label="Locked" value={rows.filter((r) => r.locked).length} icon={Lock} tone="green" />
        <StatCard label="Sets" value={new Set(rows.map((r) => `${r.subject_id}:${r.title}`)).size} icon={Layers} tone="gold" hint="distinct titles" />
      </div>
      <form className="ssu-card mb-4 flex flex-wrap items-end gap-2 p-3">
        <Select name="subject" defaultValue={subject} aria-label="Subject" className="w-auto min-w-40"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select>
        <Select name="state" defaultValue={state} aria-label="State" className="w-auto"><option value="">All</option><option value="draft">Editable</option><option value="locked">Locked</option></Select>
        <Input name="q" defaultValue={q} placeholder="Search title" aria-label="Search" className="w-auto" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {rows.length === 0 ? <EmptyState icon={FileText} title="No papers yet" description="Define sections and generation rules, then generate and lock sets." action={<LinkButton href="/faculty/papers/new" variant="gold"><Plus /> New paper</LinkButton>} /> : (
        <Table>
          <THead><TR><TH>Title</TH><TH>Subject</TH><TH>Set</TH><TH>Questions</TH><TH>Total marks</TH><TH>Status</TH><TH>Created</TH></TR></THead>
          <TBody>{rows.map((p) => (
            <TR key={p.id}>
              <TD><Link href={`/faculty/papers/${p.id}`} className="font-medium text-primary hover:underline">{p.title}</Link></TD>
              <TD className="text-xs text-muted-foreground">{p.subject?.code}</TD>
              <TD><Badge variant="gold">Set {p.set_no}</Badge></TD>
              <TD>{(p.question_ids ?? []).length}</TD>
              <TD>{p.total_marks ?? "—"}</TD>
              <TD>{p.locked ? <Badge variant="success"><Lock className="h-3 w-3" /> Locked</Badge> : <Badge variant="muted">Editable</Badge>}</TD>
              <TD className="text-xs text-muted-foreground">{fmtDate(p.created_at)}</TD>
            </TR>
          ))}</TBody>
        </Table>
      )}
    </div>
  );
}
