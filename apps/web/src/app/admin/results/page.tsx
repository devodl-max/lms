import Link from "next/link";
import { Award, Sparkles, Calculator, Megaphone, Rocket, FileBadge, GraduationCap, Pencil, CalendarPlus } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx } from "../_components/p2-lib";
import { loadPicker } from "../_components/p2-picker-data";
import { BatchSemesterPicker } from "../_components/p2-pickers";
import { ActionButton, ActionDialog } from "../_components/p2-client";
import { SimpleBars } from "../_components/p2-charts";
import { computeResults, runPromotion, overrideOutcome, generateMarksheets, createBacklogWindow, requestGrace } from "./actions";

export default async function ResultsPage({ searchParams }: PageProps<"/admin/results">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const picker = await loadPicker(admin, sp);
  const bs = picker.bsRow;

  let subjects: { id: string; code: string; name: string; credits: number }[] = [];
  let rows: { enrolment_id: string; enrolment_no: string; student: string; status: string; sgpa: number | null; credits: number; backlogs: number; outcome: string | null; override: string | null; marksheet: string | null; cells: Record<string, { i: number; e: number; gr: number; t: number; g: string; s: string } | undefined> }[] = [];
  let gradeDist: { label: string; value: number }[] = [];
  let pending = 0;
  if (bs) {
    // Scripts still with evaluators / in re-evaluation: publishing now would release incomplete marks.
    const { data: pend } = await admin.rpc("pending_evaluations", { p_batch_semester_id: bs.id });
    pending = Number(pend ?? 0);
    const [{ data: subs }, { data: srs }, { data: res }] = await Promise.all([
      admin.from("subjects").select("id, code, name, credits").eq("program_id", bs.program_id).eq("semester_id", bs.semester_id).order("code"),
      admin.from("semester_results").select("*, enrolments(id, enrolment_id, student_id, status)").eq("batch_semester_id", bs.id),
      admin.from("results").select("enrolment_id, subject_id, internal_marks, external_marks, grace_marks, total, grade, status").eq("batch_semester_id", bs.id),
    ]);
    subjects = subs ?? [];
    const studentIds = (srs ?? []).map((s) => (s.enrolments as unknown as { student_id: string }).student_id);
    const { data: profiles } = studentIds.length ? await admin.from("profiles").select("id, full_name").in("id", studentIds) : { data: [] as { id: string; full_name: string }[] };
    rows = (srs ?? []).map((sr) => {
      const e = sr.enrolments as unknown as { id: string; enrolment_id: string; student_id: string; status: string };
      const cells: (typeof rows)[number]["cells"] = {};
      for (const s of subjects) {
        const r = (res ?? []).find((x) => x.enrolment_id === e.id && x.subject_id === s.id);
        if (r) cells[s.id] = { i: Number(r.internal_marks), e: Number(r.external_marks), gr: Number(r.grace_marks ?? 0), t: Number(r.total), g: r.grade ?? "-", s: r.status };
      }
      return { enrolment_id: e.id, enrolment_no: e.enrolment_id, student: profiles?.find((p) => p.id === e.student_id)?.full_name ?? "—", status: e.status, sgpa: sr.sgpa, credits: sr.credits_earned ?? 0, backlogs: sr.backlogs ?? 0, outcome: sr.outcome, override: sr.override_reason, marksheet: sr.marksheet_ref, cells };
    }).sort((a, b) => a.enrolment_no.localeCompare(b.enrolment_no));
    const order = ["O", "A+", "A", "B+", "B", "C", "F"];
    const counts = (res ?? []).reduce<Record<string, number>>((a, r) => ({ ...a, [r.grade ?? "-"]: (a[r.grade ?? "-"] ?? 0) + 1 }), {});
    gradeDist = Object.keys(counts).sort((a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b))).map((g) => ({ label: g, value: counts[g] }));
  }
  const promoted = rows.filter((r) => r.outcome === "promoted").length;
  const backlog = rows.filter((r) => r.outcome === "backlog").length;
  const avgSgpa = rows.length ? (rows.reduce((a, r) => a + Number(r.sgpa ?? 0), 0) / rows.length).toFixed(2) : "—";

  return (
    <div>
      <PageHeader title="Results & Promotion" subtitle="Compute, review and publish. Publishing promotes everyone who cleared at least half of the papers." icon={Award} image="/brand/ssu-iconic-building-wide.webp"
        actions={<><Button asChild variant="outline"><Link href="/admin/results/grace"><Sparkles /> Grace marks</Link></Button><Button asChild variant="gold"><Link href="/admin/results/degrees"><GraduationCap /> Degrees & alumni</Link></Button></>} />
      <BatchSemesterPicker programs={picker.programs} batches={picker.batches} semesters={picker.semesters} value={{ program: picker.program, batch: picker.batch, bs: picker.bs }} />
      {!bs ? <EmptyState icon={Award} title="Select a batch-semester" description="Results are processed per batch-semester. Pick program → batch → semester above." /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
            <ActionButton variant="outline" icon={Calculator} action={computeResults.bind(null, bs.id, false)}>Compute results (preview)</ActionButton>
            <ActionButton variant="default" icon={Megaphone} disabled={pending > 0} confirm="Publish results to all students in this semester? They are notified, and those who cleared at least half of the papers move to the next semester." action={computeResults.bind(null, bs.id, true)}>Publish results</ActionButton>
            <ActionButton variant="success" icon={Rocket} confirm="Run the promotion engine on published results?" disabled={!bs.results_published_at} action={runPromotion.bind(null, bs.id)}>Re-check promotion</ActionButton>
            <ActionButton variant="secondary" icon={FileBadge} disabled={!bs.results_published_at} action={generateMarksheets.bind(null, bs.id)}>Generate marksheets</ActionButton>
            <ActionDialog title="Backlog exam registration window" description="Creates a backlog exam schedule for this semester and notifies BACKLOG students." trigger={<Button variant="ghost"><CalendarPlus /> Backlog window</Button>} action={createBacklogWindow} submitLabel="Create window">
              <input type="hidden" name="bs" value={bs.id} />
              <Field label="Name" required><Input name="name" defaultValue={`Backlog Examination Sem ${bs.number}`} required /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Registration opens" required><Input type="datetime-local" name="registration_open" required /></Field>
                <Field label="Registration closes" required><Input type="datetime-local" name="registration_close" required /></Field>
              </div>
            </ActionDialog>
            <span className="ml-auto text-xs text-muted-foreground">{bs.results_published_at ? `Published ${fmtDateTime(bs.results_published_at)}` : "Not published"}</span>
          </div>
          {pending > 0 ? <div role="status" data-testid="pending-scripts" className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-sm">{pending} script{pending === 1 ? " is" : "s are"} still being evaluated or re-evaluated. Publishing unlocks once every script is submitted and moderated.</div> : null}
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Students processed" value={rows.length} icon={Award} />
            <StatCard label="Promoted" value={promoted} tone="green" />
            <StatCard label="Backlog" value={backlog} tone={backlog ? "maroon" : "muted"} />
            <StatCard label="Average SGPA" value={avgSgpa} tone="gold" />
          </div>
          {rows.length === 0 ? <EmptyState icon={Calculator} title="No results computed" description="Click “Compute results (preview)” to run internal + external marks, grades and SGPA for every student in this semester." /> : (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Section title="Results table" description="Per subject: internal / external / total · grade">
                  <Table>
                    <THead>
                      <TR><TH>Student</TH>{subjects.map((s) => <TH key={s.id} title={s.name}>{s.code}</TH>)}<TH>SGPA</TH><TH>Credits</TH><TH>Backlogs</TH><TH>Outcome</TH><TH>Status</TH><TH className="text-right">Override</TH></TR>
                    </THead>
                    <TBody>
                      {rows.map((r) => (
                        <TR key={r.enrolment_id}>
                          <TD><div className="font-medium">{r.student}</div><div className="font-mono text-[10px] text-muted-foreground">{r.enrolment_no}</div></TD>
                          {subjects.map((s) => { const c = r.cells[s.id]; return <TD key={s.id} className="text-xs">{c ? <span className={c.s === "pass" ? "" : "text-destructive"}>{c.i}/{c.e}{c.gr ? <span className="text-success" title="Grace marks">+{c.gr}</span> : null}/<b>{c.t}</b> <Badge variant={c.s === "pass" ? "success" : "destructive"} className="ml-1 px-1.5">{c.g}</Badge></span> : "—"}</TD>; })}
                          <TD className="font-semibold">{r.sgpa ?? "—"}</TD>
                          <TD>{r.credits}</TD>
                          <TD>{r.backlogs}</TD>
                          <TD><StatusBadge status={r.outcome} />{r.override ? <div className="mt-0.5 max-w-[10rem] truncate text-[10px] text-muted-foreground" title={r.override}>override: {r.override}</div> : null}</TD>
                          <TD><StatusBadge status={r.status} />{r.marksheet ? <Link className="ml-1 text-[10px] text-primary hover:underline" href={`/api/admin/certificates/file?bucket=certificates&path=${encodeURIComponent(r.marksheet)}`}>marksheet</Link> : null}</TD>
                          <TD className="whitespace-nowrap text-right">
                            <ActionDialog title={`Grace marks — ${r.student}`} description="Goes to the super admin for approval. Approved marks are added to the total." trigger={<Button size="icon-sm" variant="ghost" aria-label="Propose grace marks"><Sparkles /></Button>} action={requestGrace} submitLabel="Send for approval">
                              <input type="hidden" name="bs" value={bs.id} /><input type="hidden" name="enrolment_id" value={r.enrolment_id} />
                              <Field label="Subject" required><Select name="subject_id" required defaultValue={subjects.find((s) => r.cells[s.id]?.s === "fail")?.id ?? ""}><option value="" disabled>Choose…</option>{subjects.filter((s) => r.cells[s.id]).map((s) => <option key={s.id} value={s.id}>{s.code} · total {r.cells[s.id]?.t}</option>)}</Select></Field>
                              <Field label="Grace marks" required hint="1 to 20"><Input name="marks" type="number" min={0.5} max={20} step={0.5} required /></Field>
                              <Field label="Remarks" required><Textarea name="remarks" required minLength={5} placeholder="e.g. As per Examination Committee resolution …" /></Field>
                            </ActionDialog>
                            <ActionDialog title={`Override outcome — ${r.student}`} description="Sets the semester outcome and the enrolment status with your reason (audited)." trigger={<Button size="icon-sm" variant="ghost" aria-label="Override outcome"><Pencil /></Button>} action={overrideOutcome.bind(null, bs.id, r.enrolment_id)} submitLabel="Apply override" variant="destructive">
                              <Field label="Outcome" required><Select name="outcome" defaultValue={r.outcome ?? "promoted"}><option value="promoted">Promoted</option><option value="backlog">Backlog</option></Select></Field>
                              <Field label="Reason" required><Textarea name="reason" placeholder="e.g. Grace marks approved by Examination Committee on …" required minLength={5} /></Field>
                            </ActionDialog>
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </Section>
              </div>
              <div>
                <Card>
                  <CardHeader><CardTitle>Grade distribution</CardTitle><CardDescription>All subjects in this semester</CardDescription></CardHeader>
                  <CardContent><SimpleBars data={gradeDist} valueLabel="Results" /></CardContent>
                </Card>
                <Card className="mt-4">
                  <CardHeader><CardTitle>Outcome</CardTitle></CardHeader>
                  <CardContent><SimpleBars data={[{ label: "Promoted", value: promoted, tone: "green" }, { label: "Backlog", value: backlog, tone: "red" }]} height={160} valueLabel="Students" /></CardContent>
                </Card>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
