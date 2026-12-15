import { Award, Download, TrendingUp, RefreshCw, GraduationCap } from "lucide-react";
import { SgpaChart } from "./sgpa-chart";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/input";
import { fmtDate, cn } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { ProgressRing } from "../_components/progress-ring";
import { SubmitButton } from "../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../_components/misc";
import { requestReEvaluation } from "./actions";

const REEVAL_MSG: Record<string, { tone: "ok" | "err"; text: string }> = {
  sent: { tone: "ok", text: "Re-evaluation requested. Your faculty will review the script; you will be notified of the outcome." },
  closed: { tone: "err", text: "The re-evaluation window for this semester has closed." },
  open: { tone: "err", text: "A re-evaluation for this subject is already in progress." },
  done: { tone: "err", text: "This subject has already been re-evaluated; the outcome is final." },
  reason: { tone: "err", text: "Please give a reason of at least 10 characters." },
  readonly: { tone: "err", text: "Your access is read-only." },
  error: { tone: "err", text: "Could not send the request. Please try again." },
};

export default async function ResultsPage({ searchParams }: PageProps<"/student/results">) {
  const sp = await searchParams;
  const msg = typeof sp.reeval === "string" ? REEVAL_MSG[sp.reeval] : undefined;
  const { enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  if (!enrolment) return <EmptyState icon={Award} title="No active enrolment" />;
  const [{ data: semResults }, { data: results }, { data: subjects }, { data: bsRows }, { data: semesters }, { data: evaluations }] = await Promise.all([
    supabase.from("semester_results").select("*").eq("enrolment_id", enrolment.id),
    supabase.from("results").select("*").eq("enrolment_id", enrolment.id).eq("published", true),
    supabase.from("subjects").select("id, code, name, credits, type").eq("program_id", enrolment.program_id),
    supabase.from("batch_semesters").select("id, semester_id, start_date, end_date, results_published_at").eq("batch_id", enrolment.batch_id),
    supabase.from("semesters").select("id, number, credits_required").eq("program_id", enrolment.program_id),
    supabase.from("evaluations").select("id, status, re_evaluation_request").not("re_evaluation_request", "is", null),
  ]);
  const { data: win } = await supabase.from("platform_settings").select("value").eq("key", "re_evaluation_window_days").maybeSingle();
  const windowDays = Number(win?.value ?? 15) || 15;
  const subj = new Map((subjects ?? []).map((s) => [s.id, s] as const));
  const semNo = new Map((semesters ?? []).map((s) => [s.id, s] as const));
  const bs = (bsRows ?? []).map((b) => ({ ...b, number: semNo.get(b.semester_id)?.number ?? 0, credits_required: semNo.get(b.semester_id)?.credits_required ?? 0 })).sort((a, b) => a.number - b.number);
  const reqOf = (e: { re_evaluation_request: unknown }) => (e.re_evaluation_request ?? {}) as { result_id?: string; resolved_at?: string; outcome?: string; outcome_total?: number };
  const pendingReeval = new Set((evaluations ?? []).filter((e) => e.status === "re_evaluation").map((e) => reqOf(e).result_id).filter(Boolean));
  const reviewed = new Map((evaluations ?? []).filter((e) => reqOf(e).resolved_at && reqOf(e).result_id).map((e) => [reqOf(e).result_id!, reqOf(e)] as const));
  const cgpa = enrolment.cgpa ?? (semResults?.length ? Number((semResults.reduce((a, s) => a + Number(s.sgpa ?? 0), 0) / semResults.length).toFixed(2)) : null);
  const totalCredits = enrolment.program?.total_credits ?? 0;
  const pct = totalCredits ? (enrolment.credits_earned / totalCredits) * 100 : 0;
  const published = bs.filter((b) => (semResults ?? []).some((s) => s.batch_semester_id === b.id && s.published_at) || (results ?? []).some((r) => r.batch_semester_id === b.id));

  return (
    <div>
      <PageHeader title="Results" subtitle={`${enrolment.program?.name ?? ""} · ${enrolment.batch?.intake_label ?? ""}`} icon={Award} image="/brand/ssu-iconic-building-wide.webp" actions={<StatusBadge status={enrolment.status} className="border-white/30 bg-white/15 text-white" />} />
      {msg ? <div role={msg.tone === "ok" ? "status" : "alert"} data-testid="reeval-msg" className={cn("mb-4 rounded-xl border px-4 py-2 text-sm", msg.tone === "ok" ? "border-green/30 bg-green/10 text-green" : "border-destructive/30 bg-destructive/10 text-destructive")}>{msg.text}</div> : null}
      {readOnly ? <ReadOnlyBanner status={enrolment.status} /> : null}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="ssu-card flex items-center gap-4 p-4">
          <ProgressRing value={cgpa ? (cgpa / 10) * 100 : 0} size={72} stroke={8} tone="gold" label={<span className="text-sm">{cgpa ?? "—"}</span>} sub="CGPA" />
          <div><div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cumulative</div><div className="text-sm">{published.length} of {enrolment.program?.duration_semesters ?? bs.length} semesters published</div></div>
        </div>
        <StatCard label="Credits earned" value={`${enrolment.credits_earned} / ${totalCredits || "—"}`} hint={`${Math.round(pct)}% of programme`} icon={TrendingUp} tone="green" />
        <StatCard label="Backlogs" value={(semResults ?? []).reduce((a, s) => a + (s.backlogs ?? 0), 0)} hint="Across published semesters" icon={RefreshCw} tone="muted" />
      </div>

      {published.length ? (
        <div className="ssu-card mb-6 p-4" data-testid="sgpa-chart">
          <div className="mb-1 text-sm font-semibold">SGPA by semester</div>
          <SgpaChart cgpa={cgpa} points={published.map((b) => { const sr = (semResults ?? []).find((x) => x.batch_semester_id === b.id); return { sem: `Sem ${b.number}`, sgpa: Number(sr?.sgpa ?? 0), credits: Number(sr?.credits_earned ?? 0) }; })} />
        </div>
      ) : null}
      {published.length === 0 ? <EmptyState icon={Award} title="No results published yet" description="Results appear here once the examination cell publishes them for your batch." /> : null}

      <div className="space-y-6">
        {published.map((b) => {
          const sr = (semResults ?? []).find((s) => s.batch_semester_id === b.id);
          const rows = (results ?? []).filter((r) => r.batch_semester_id === b.id).sort((x, y) => (subj.get(x.subject_id)?.code ?? "").localeCompare(subj.get(y.subject_id)?.code ?? ""));
          return (
            <Card key={b.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 font-display text-lg">Semester {b.number}{sr?.outcome ? <StatusBadge status={sr.outcome} /> : null}</CardTitle>
                  <CardDescription>{fmtDate(b.start_date)} – {fmtDate(b.end_date)} · published {fmtDate(sr?.published_at ?? b.results_published_at)}</CardDescription>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-center"><div className="text-2xl font-bold leading-none text-primary">{sr?.sgpa ?? "—"}</div><div className="text-[10px] uppercase text-muted-foreground">SGPA</div></div>
                  <div className="text-center"><div className="text-2xl font-bold leading-none">{sr?.credits_earned ?? rows.filter((r) => r.status === "pass").reduce((a, r) => a + (subj.get(r.subject_id)?.credits ?? 0), 0)}</div><div className="text-[10px] uppercase text-muted-foreground">Credits</div></div>
                  <LinkButton href={`/api/student/marksheet/${b.id}`} variant="outline" size="sm"><Download /> Marksheet</LinkButton>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <THead><TR><TH>Subject</TH><TH className="text-right">Internal</TH><TH className="text-right">External</TH><TH className="text-right">Total</TH><TH>Grade</TH><TH>Status</TH><TH></TH></TR></THead>
                  <TBody>
                    {rows.map((r) => {
                      const s = subj.get(r.subject_id);
                      const failed = r.status === "fail";
                      return (
                        <TR key={r.id} className={cn(failed && "bg-destructive/5")}>
                          <TD><div className="font-medium">{s?.name ?? r.subject_id}</div><div className="text-xs text-muted-foreground">{s?.code} · {s?.credits} cr</div></TD>
                          <TD className="text-right">{r.internal_marks}</TD>
                          <TD className="text-right">{r.external_marks}</TD>
                          <TD className="text-right font-semibold">{r.total}</TD>
                          <TD><span className={cn("inline-flex h-7 w-9 items-center justify-center rounded-lg text-xs font-bold", failed ? "bg-destructive/10 text-destructive" : "bg-green/10 text-green")}>{r.grade ?? "—"}</span></TD>
                          <TD><StatusBadge status={r.status} /></TD>
                          <TD>
                            {reviewed.has(r.id) ? <Pill tone="muted">Re-evaluated{reviewed.get(r.id)?.outcome === "rejected" ? " · unchanged" : ""}</Pill> : failed && !readOnly ? (
                              pendingReeval.has(r.id) ? <Pill tone="gold">Re-evaluation requested</Pill> : b.results_published_at && Date.now() > new Date(b.results_published_at).getTime() + windowDays * 86_400_000 ? <span className="text-xs text-muted-foreground">Window closed</span> : (
                                <details className="text-xs">
                                  <summary className="cursor-pointer text-primary underline">Request re-evaluation</summary>
                                  <form action={requestReEvaluation} className="mt-2 w-56 space-y-1">
                                    <input type="hidden" name="subject_id" value={r.subject_id} />
                                    <input type="hidden" name="batch_semester_id" value={b.id} />
                                    <Textarea name="reason" required rows={2} placeholder="Reason" maxLength={1000} aria-label="Reason for re-evaluation" />
                                    <SubmitButton size="sm" variant="outline">Send</SubmitButton>
                                  </form>
                                </details>
                              )
                            ) : null}
                          </TD>
                        </TR>
                      );
                    })}
                    {rows.length === 0 ? <TR><TD colSpan={7} className="text-center text-muted-foreground">Subject-wise marks not published yet.</TD></TR> : null}
                  </TBody>
                </Table>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground"><GraduationCap className="h-4 w-4" /> Degree eligibility and certificates are on the <a href="/student/certificates" className="underline">Certificates</a> page.</div>
    </div>
  );
}
