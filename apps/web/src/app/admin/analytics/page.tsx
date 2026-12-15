import Link from "next/link";
import { BarChart3, Users, BookOpenCheck, ListChecks, CalendarCheck, AlertTriangle, GraduationCap, Download } from "lucide-react";
import { PageHeader, StatCard, EmptyState, Table, THead, TBody, TR, TH, TD, Section } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Select, Field } from "@/components/ui/input";
import { Progress } from "@/components/ui/primitives";
import { cn, fmtDateTime } from "@/lib/utils";
import { loadProgramProgress, type LearnerProgress } from "@/lib/analytics/program-progress";
import { adminCtx, qs, sp, type SP } from "../_components/p1-lib";
import { FilterBar, Pagination, Pill } from "../_components/p1-ui";
import { SimpleBars } from "../_components/p2-charts";

export const dynamic = "force-dynamic";
const SIZE = 50;
const SORTS: Record<string, { label: string; fn: (a: LearnerProgress, b: LearnerProgress) => number }> = {
  completion: { label: "Semester completion (low first)", fn: (a, b) => a.semesterCompletion - b.semesterCompletion },
  completion_desc: { label: "Semester completion (high first)", fn: (a, b) => b.semesterCompletion - a.semesterCompletion },
  risk: { label: "Risk (high first)", fn: (a, b) => ["high", "medium", "low"].indexOf(a.risk) - ["high", "medium", "low"].indexOf(b.risk) },
  cgpa: { label: "CGPA (high first)", fn: (a, b) => (b.cgpa ?? -1) - (a.cgpa ?? -1) },
  semester: { label: "Semester", fn: (a, b) => a.semester - b.semester || a.name.localeCompare(b.name) },
  name: { label: "Name", fn: (a, b) => a.name.localeCompare(b.name) },
};
const riskTone = { high: "red", medium: "gold", low: "green" } as const;

/** Programme analytics: overall progress of every learner, per programme (UGC: learner monitoring & analytics). */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const params = await searchParams;
  const { db } = await adminCtx();
  const { data: programs } = await db.from("programs").select("id, code, name").eq("active", true).order("code");
  const code = sp(params, "program", programs?.[0]?.code ?? "");
  const batchId = sp(params, "batch");
  const semester = Number(sp(params, "semester")) || undefined;
  const sort = SORTS[sp(params, "sort", "completion")] ? sp(params, "sort", "completion") : "completion";
  const page = Math.max(1, Number(sp(params, "page", "1")) || 1);

  const data = code ? await loadProgramProgress(db, code, { batchId: batchId || undefined, semester }) : null;
  const rows = (data?.learners ?? []).slice().sort(SORTS[sort].fn);
  const pageRows = rows.slice((page - 1) * SIZE, page * SIZE);
  const keep = { program: code, batch: batchId || undefined, semester: semester ? String(semester) : undefined, sort };

  return (
    <div>
      <PageHeader title="Learner analytics" subtitle="Overall progress of each learner, per programme: content completion, quizzes, attendance, CGPA and risk." icon={BarChart3} image="/brand/ssu-iconic-building-wide.webp" />

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Programme">
        {(programs ?? []).map((p) => (
          <Link key={p.id} role="tab" aria-selected={p.code === code} href={`/admin/analytics?${qs({ program: p.code })}`} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", p.code === code ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{p.code}</Link>
        ))}
      </div>

      {!data ? (
        <EmptyState icon={BarChart3} title="No programme selected" description="Create a programme first." />
      ) : (
        <>
          <FilterBar action="/admin/analytics" hidden={{ program: code }}>
            <Field label="Batch"><Select name="batch" defaultValue={batchId}><option value="">All batches</option>{data.batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></Field>
            <Field label="Semester"><Select name="semester" defaultValue={semester ? String(semester) : ""}><option value="">All</option>{Array.from({ length: data.program.duration_semesters }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Semester {n}</option>)}</Select></Field>
            <Field label="Sort by"><Select name="sort" defaultValue={sort}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
            <Button type="submit" size="sm">Apply</Button>
            <Button asChild size="sm" variant="outline" className="ml-auto"><a href={`/api/admin/analytics?${qs(keep)}`}><Download /> Export CSV</a></Button>
          </FilterBar>

          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="analytics-summary">
            <StatCard label="Active learners" value={data.summary.active} hint={`${data.summary.learners} enrolled in ${data.program.code}`} icon={Users} />
            <StatCard label="Avg semester completion" value={`${data.summary.avgSemesterCompletion}%`} icon={BookOpenCheck} tone="green" />
            <StatCard label="Avg quiz score" value={data.summary.avgQuiz != null ? `${data.summary.avgQuiz}%` : "—"} icon={ListChecks} tone="gold" />
            <StatCard label="Avg attendance" value={data.summary.avgAttendance != null ? `${data.summary.avgAttendance}%` : "—"} icon={CalendarCheck} />
            <StatCard label="At risk" value={data.summary.atRisk} hint="medium or high" icon={AlertTriangle} tone={data.summary.atRisk ? "maroon" : "muted"} />
            <StatCard label="Avg CGPA" value={data.summary.avgCgpa ?? "—"} icon={GraduationCap} tone="muted" />
          </div>

          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Completion of the current semester</CardTitle><CardDescription>Active learners by share of published content completed</CardDescription></CardHeader>
              <CardContent><SimpleBars data={data.distribution} valueLabel="Learners" title="Learners by semester completion" height={200} /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Average completion by semester</CardTitle><CardDescription>Learners grouped by the semester they are in now</CardDescription></CardHeader>
              <CardContent><SimpleBars data={data.bySemester} valueLabel="Average completion" format="percent" title="Average completion by semester" height={200} /></CardContent>
            </Card>
          </div>

          <Section title={`Learners · ${data.program.name}`} description={`${rows.length} learner(s). Completion counts published content items marked done.`}>
            {rows.length === 0 ? (
              <EmptyState icon={Users} title="No learners match these filters" />
            ) : (
              <>
                <Table data-testid="analytics-table">
                  <THead><TR><TH>Learner</TH><TH>Batch</TH><TH>Sem</TH><TH>Status</TH><TH className="min-w-[160px]">Semester completion</TH><TH>Programme</TH><TH>Quiz avg</TH><TH>Attendance</TH><TH>CGPA</TH><TH>Risk</TH><TH>Last login</TH></TR></THead>
                  <TBody>
                    {pageRows.map((l) => (
                      <TR key={l.enrolmentUuid}>
                        <TD><Link href={`/admin/students/${l.enrolmentUuid}`} className="font-medium text-primary hover:underline">{l.name}</Link><div className="font-mono text-[11px] text-muted-foreground">{l.enrolmentId}</div></TD>
                        <TD>{l.batch}</TD>
                        <TD>{l.semester}</TD>
                        <TD><StatusBadge status={l.status} /></TD>
                        <TD><div className="flex items-center gap-2"><Progress value={l.semesterCompletion} tone={l.semesterCompletion >= 75 ? "green" : l.semesterCompletion >= 40 ? "gold" : "maroon"} className="h-2 w-24" aria-label={`Semester completion ${l.semesterCompletion}%`} /><span className="text-xs font-semibold tabular-nums" data-testid="semester-completion">{l.semesterCompletion}%</span></div></TD>
                        <TD className="tabular-nums">{l.overallCompletion}%<div className="text-[11px] text-muted-foreground">{l.doneItems}/{l.totalItems} items</div></TD>
                        <TD className="tabular-nums">{l.quizAvg != null ? `${l.quizAvg}%` : "—"}</TD>
                        <TD className="tabular-nums">{l.attendance != null ? `${l.attendance}%` : "—"}</TD>
                        <TD className="tabular-nums">{l.cgpa ?? "—"}</TD>
                        <TD><Pill tone={riskTone[l.risk]}>{l.risk}</Pill></TD>
                        <TD className="text-xs">{l.lastLogin ? fmtDateTime(l.lastLogin) : "Never"}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                <Pagination page={page} size={SIZE} total={rows.length} basePath="/admin/analytics" params={keep} />
              </>
            )}
          </Section>

          <Section title="Published content per course" description="Content items students can complete, by semester and course." className="mt-6">
            <div className="grid gap-3 md:grid-cols-2">
              {data.subjectsBySemester.map((s) => (
                <div key={s.semester} className="ssu-card p-4">
                  <div className="mb-2 font-semibold">Semester {s.semester}</div>
                  <ul className="space-y-1 text-sm">{s.subjects.map((x) => <li key={x.id} className="flex justify-between gap-2"><span><span className="font-mono text-xs">{x.code}</span> {x.name}</span><span className="tabular-nums text-muted-foreground">{x.items} items</span></li>)}</ul>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
