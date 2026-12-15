import Link from "next/link";
import { Download, Flag, ShieldCheck } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { loadIncidents, type IncidentFilters } from "@/lib/exam/incidents";
import { flagLabel } from "@/lib/exam/types";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { EmptyState, PageHeader, StatCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui/blocks";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Label } from "@/components/ui/input";
import { FlagBadge } from "../_components/flags";

export const dynamic = "force-dynamic";

export default async function IncidentsPage({ searchParams }: { searchParams: Promise<IncidentFilters> }) {
  const sp = await searchParams;
  await requireRole("proctor");
  const filters: IncidentFilters = { status: sp.status || undefined, severity: sp.severity || undefined, exam: sp.exam || undefined, from: sp.from || undefined, to: sp.to || undefined, q: sp.q || undefined };
  const { incidents, exams } = await loadIncidents(filters);
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => !!v) as [string, string][]).toString();
  const high = incidents.filter((i) => i.bySeverity.high > 0).length;
  const terminated = incidents.filter((i) => i.status === "terminated").length;
  const holds = incidents.filter((i) => i.legalHold).length;

  return (
    <div>
      <PageHeader
        title="Incident reports"
        subtitle="Every attempt with proctoring flags across all exams. Filter, review and export for the examination cell."
        icon={Flag}
        crumbs={[{ label: "Proctor", href: "/proctor" }, { label: "Incidents" }]}
        actions={<Button asChild variant="gold"><a href={`/api/exam/incidents.csv${qs ? `?${qs}` : ""}`}><Download /> Export CSV</a></Button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Flagged attempts" value={incidents.length} icon={Flag} tone="gold" />
        <StatCard label="With high severity" value={high} tone="maroon" />
        <StatCard label="Terminated" value={terminated} tone="muted" />
        <StatCard label="On legal hold" value={holds} icon={ShieldCheck} tone="green" />
      </div>
      <form className="ssu-card mb-4 grid gap-3 p-4 md:grid-cols-6" method="get">
        <div className="space-y-1"><Label htmlFor="q">Attempt code</Label><Input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="e.g. 3F9A" /></div>
        <div className="space-y-1"><Label htmlFor="exam">Exam</Label><Select id="exam" name="exam" defaultValue={sp.exam ?? ""}><option value="">All exams</option>{exams.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</Select></div>
        <div className="space-y-1"><Label htmlFor="severity">Min severity</Label><Select id="severity" name="severity" defaultValue={sp.severity ?? ""}><option value="">Any</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></Select></div>
        <div className="space-y-1"><Label htmlFor="status">Status</Label><Select id="status" name="status" defaultValue={sp.status ?? ""}><option value="">Any</option><option value="in_progress">In progress</option><option value="submitted">Submitted</option><option value="terminated">Terminated</option></Select></div>
        <div className="space-y-1"><Label htmlFor="from">From</Label><Input id="from" name="from" type="date" defaultValue={sp.from ?? ""} /></div>
        <div className="flex items-end gap-2"><div className="flex-1 space-y-1"><Label htmlFor="to">To</Label><Input id="to" name="to" type="date" defaultValue={sp.to ?? ""} /></div><Button type="submit">Filter</Button></div>
      </form>
      <p className="mb-3 text-xs text-muted-foreground">Proctoring records are retained until exam date + 5 years (UGC). Open an attempt to set a legal hold. Student names are never shown here.</p>
      {!incidents.length ? (
        <EmptyState icon={ShieldCheck} title="No incidents match" description="Flagged attempts and terminations will be listed here. Try widening the filters." />
      ) : (
        <Table>
          <THead><TR><TH>Attempt</TH><TH>Subject</TH><TH>Exam date</TH><TH>Status</TH><TH>Flags</TH><TH>Risk</TH><TH>Last flag</TH><TH>Face</TH><TH>Retained until</TH><TH /></TR></THead>
          <TBody>
            {incidents.map((i) => (
              <TR key={i.attemptId}>
                <TD className="font-mono font-semibold">{i.code}</TD>
                <TD><div className="font-medium">{i.subject}</div><div className="text-xs text-muted-foreground">{i.subjectCode}</div></TD>
                <TD>{fmtDate(i.examDate)}</TD>
                <TD><StatusBadge status={i.status} /></TD>
                <TD><FlagBadge count={i.flags.length} bySeverity={i.bySeverity} /></TD>
                <TD><Badge variant={i.recommendation === "terminate" ? "destructive" : i.recommendation === "review" ? "gold" : "success"}>{i.riskScore}</Badge></TD>
                <TD className="text-xs">{i.lastFlag ? <>{flagLabel(i.lastFlag.type)}<div className="text-muted-foreground">{i.lastFlag.at ? fmtDateTime(i.lastFlag.at) : ""}</div></> : "—"}</TD>
                <TD>{i.faceMatch !== null ? `${Math.round(i.faceMatch * 100)}%` : "—"}</TD>
                <TD className="text-xs">{i.retentionUntil ? fmtDate(i.retentionUntil) : "—"}{i.legalHold ? <Badge variant="gold" className="ml-1">hold</Badge> : null}</TD>
                <TD className="text-right"><Link href={`/proctor/attempts/${i.attemptId}`} className="text-sm font-semibold text-primary hover:underline">Review</Link></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
