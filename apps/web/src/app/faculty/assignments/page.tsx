import Link from "next/link";
import { ClipboardList, Plus, ShieldCheck, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton, StatCard } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/utils";

export default async function AssignmentsPage({ searchParams }: PageProps<"/faculty/assignments">) {
  const sp = await searchParams;
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const subject = typeof sp.subject === "string" ? sp.subject : "";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const when = typeof sp.when === "string" ? sp.when : "";
  let query = supabase.from("assignments").select("id, title, subject_id, due_at, max_marks, turnitin_enabled, peer_review, group_assignment, created_at, subject:subjects(code)").in("subject_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).order("due_at", { ascending: false, nullsFirst: false }).limit(300);
  if (subject) query = query.eq("subject_id", subject);
  if (when === "open") query = query.gte("due_at", new Date().toISOString());
  if (when === "closed") query = query.lt("due_at", new Date().toISOString());
  const { data } = await query;
  const rows = (data ?? []).filter((a) => !q || a.title.toLowerCase().includes(q));
  const { data: subs } = rows.length ? await supabase.from("submissions").select("assignment_id, marks, similarity_score").in("assignment_id", rows.map((r) => r.id)).limit(10000) : { data: [] as never[] };
  const agg = new Map<string, { n: number; graded: number; flagged: number }>();
  (subs ?? []).forEach((s) => { const a = agg.get(s.assignment_id) ?? { n: 0, graded: 0, flagged: 0 }; a.n++; if (s.marks != null) a.graded++; if ((s.similarity_score ?? 0) >= 25) a.flagged++; agg.set(s.assignment_id, a); });
  const pendingGrading = [...agg.values()].reduce((s, a) => s + (a.n - a.graded), 0);

  return (
    <div>
      <PageHeader title="Assignments" subtitle="Rubric-graded assignments with deadlines, resubmission rules and Turnitin similarity." icon={ClipboardList} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Assignments" }]} actions={<LinkButton href="/faculty/assignments/new" variant="gold"><Plus /> New assignment</LinkButton>} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Assignments" value={rows.length} icon={ClipboardList} />
        <StatCard label="Submissions" value={subs?.length ?? 0} icon={Users} tone="gold" />
        <StatCard label="Awaiting grading" value={pendingGrading} icon={ShieldCheck} tone={pendingGrading ? "maroon" : "green"} />
      </div>
      <form className="ssu-card mb-4 flex flex-wrap items-end gap-2 p-3">
        <Select name="subject" defaultValue={subject} aria-label="Subject" className="w-auto min-w-40"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select>
        <Select name="when" defaultValue={when} aria-label="Deadline" className="w-auto"><option value="">Any deadline</option><option value="open">Open</option><option value="closed">Closed</option></Select>
        <Input name="q" defaultValue={q} placeholder="Search title" aria-label="Search" className="w-auto" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No assignments" description="Create your first assignment with a rubric and deadline." action={<LinkButton href="/faculty/assignments/new" variant="gold"><Plus /> New assignment</LinkButton>} />
      ) : (
        <Table>
          <THead><TR><TH>Title</TH><TH>Subject</TH><TH>Due</TH><TH>Marks</TH><TH>Submissions</TH><TH>Flags</TH><TH>Options</TH><TH></TH></TR></THead>
          <TBody>
            {rows.map((a) => {
              const s = agg.get(a.id);
              const closed = a.due_at && new Date(a.due_at) < new Date();
              return (
                <TR key={a.id}>
                  <TD><Link href={`/faculty/assignments/${a.id}`} className="font-medium text-primary hover:underline">{a.title}</Link></TD>
                  <TD className="text-xs text-muted-foreground">{a.subject?.code}</TD>
                  <TD className="text-xs">{a.due_at ? <span className={closed ? "text-muted-foreground" : "font-medium"}>{fmtDateTime(a.due_at)}</span> : "—"}</TD>
                  <TD>{a.max_marks}</TD>
                  <TD>{s ? `${s.graded}/${s.n} graded` : "0"}</TD>
                  <TD>{s?.flagged ? <Badge variant="destructive">{s.flagged} ≥25%</Badge> : <span className="text-xs text-muted-foreground">—</span>}</TD>
                  <TD className="space-x-1">{a.turnitin_enabled ? <Badge variant="muted">Turnitin</Badge> : null}{a.peer_review ? <Badge variant="muted">Peer</Badge> : null}{a.group_assignment ? <Badge variant="muted">Group</Badge> : null}</TD>
                  <TD><LinkButton href={`/faculty/assignments/${a.id}/submissions`} size="sm" variant="outline">Submissions</LinkButton></TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
