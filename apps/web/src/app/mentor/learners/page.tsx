import Link from "next/link";
import type { Metadata } from "next";
import { Users, NotebookPen, BarChart3, Search } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton } from "@/components/ui/blocks";
import { Avatar } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth";
import { getLearners } from "@/lib/mentor";
import { cn, fromNow, pct } from "@/lib/utils";
import { RiskPill } from "@/components/mentor/risk-pill";

export const metadata: Metadata = { title: "My learners" };

export default async function LearnersPage({ searchParams }: PageProps<"/mentor/learners">) {
  const user = await requireRole("mentor");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const risk = typeof sp.risk === "string" ? sp.risk : "";
  const all = await getLearners(user.id);
  const list = all.filter((l) => (!q || l.full_name.toLowerCase().includes(q) || (l.email ?? "").includes(q) || (l.enrolment?.enrolment_id ?? "").toLowerCase().includes(q)) && (!risk || l.risk.level === risk) && (sp.inactive !== "1" || !l.last_login_at || Date.now() - Date.parse(l.last_login_at) > 7 * 86_400_000));
  return (
    <>
      <PageHeader title="My learners" subtitle={`${all.length} assigned · ${all.filter((l) => l.risk.level === "high").length} high risk`} icon={Users} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-2.5 h-5 w-5 text-muted-foreground" /><Input name="q" defaultValue={q} placeholder="Search name, email, enrolment ID" className="pl-10" aria-label="Search learners" /></div>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {[["", "All"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]].map(([v, label]) => (
            <Link key={v} href={`/mentor/learners?${new URLSearchParams({ ...(q ? { q } : {}), ...(v ? { risk: v } : {}) })}`} className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", risk === v ? "bg-card text-primary shadow-sm" : "text-muted-foreground")}>{label}</Link>
          ))}
        </div>
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {list.length === 0 ? (
        <EmptyState icon={Users} title={all.length ? "No learners match" : "No learners assigned yet"} description={all.length ? "Try another search or risk filter." : "Learners are assigned automatically at enrolment."} />
      ) : (
        <Table>
          <THead><TR><TH>Learner</TH><TH>Programme / batch</TH><TH>Risk</TH><TH>Last login</TH><TH className="text-right">Attendance</TH><TH className="text-right">Quiz avg</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {list.map((l) => (
              <TR key={l.id}>
                <TD><div className="flex items-center gap-2"><Avatar src={l.photo_url} name={l.full_name} size="sm" /><div className="min-w-0"><div className="truncate font-semibold">{l.full_name}</div><div className="truncate text-xs text-muted-foreground">{l.enrolment?.enrolment_id ?? l.email}</div></div></div></TD>
                <TD>{l.enrolment ? <div><div className="font-medium">{l.enrolment.program_code} · {l.enrolment.batch_label}</div><StatusBadge status={l.enrolment.status} className="mt-0.5" /></div> : <span className="text-muted-foreground">—</span>}</TD>
                <TD><RiskPill level={l.risk.level} score={l.risk.score} /></TD>
                <TD className="whitespace-nowrap text-xs">{l.last_login_at ? fromNow(l.last_login_at) : <span className="text-destructive">never</span>}</TD>
                <TD className="text-right font-mono">{l.attendance_pct === null ? "—" : pct(l.attendance_pct)}</TD>
                <TD className="text-right font-mono">{l.quiz_avg === null ? "—" : pct(l.quiz_avg)}</TD>
                <TD><div className="flex justify-end gap-1"><LinkButton href={`/mentor/interactions?student=${l.id}`} size="sm" variant="outline"><NotebookPen /> Log</LinkButton><LinkButton href={`/mentor/learners/${l.id}`} size="sm"><BarChart3 /> Progress</LinkButton></div></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
