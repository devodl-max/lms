import Link from "next/link";
import { SimpleBars } from "./_components/p2-charts";
import { riskMap } from "@/lib/risk";
import { startOfMonth, addDays } from "date-fns";
import {
  LayoutDashboard, FolderKanban, Users, Layers, Building2, CalendarDays, FileText, Award, Wallet, GraduationCap, UserCog, Megaphone, BarChart3, ShieldCheck, Eye, LifeBuoy, Settings,
  Inbox, Clock, Video, AlertTriangle, Activity, CheckCircle2, XCircle, ArrowRight,
} from "lucide-react";
import { PageHeader, StatCard, ActionTile, Section, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { fromNow, inr, startOfIstDay, titleCase } from "@/lib/utils";
import { adminCtx } from "./_components/p1-lib";
import { MiniBarChart } from "./_components/p1-charts";
import { Pill } from "./_components/p1-ui";
import { ADMISSIONS_ENABLED } from "@/lib/features";

export const dynamic = "force-dynamic";

type Health = { status: string; db: string; latency_ms: number; adapters: Record<string, string>; version?: string; region?: string } | null;

async function fetchHealth(): Promise<Health> {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    return (await res.json()) as Health;
  } catch {
    return null;
  }
}

export default async function AdminDashboard() {
  const { db } = await adminCtx();
  const now = new Date();
  const monthStart = startOfMonth(now).toISOString();
  const dayStart = startOfIstDay(now).toISOString();
  const dayEnd = new Date(startOfIstDay(now).getTime() + 86_400_000 - 1).toISOString();
  const weekEnd = addDays(now, 7).toISOString();

  // Admissions funnel for this intake year: how many reached each step.
  const { data: funnelRows } = await db.from("applications").select("status").gte("created_at", `${new Date().getFullYear()}-01-01`).limit(20000);
  const FUNNEL = ["APPLICANT", "VERIFIED", "SHORTLISTED", "FEE_PAID", "ENROLLED"] as const;
  const reached = (i: number) => (funnelRows ?? []).filter((r) => FUNNEL.indexOf(r.status as (typeof FUNNEL)[number]) >= i || (i === 0 && r.status !== "DRAFT")).length;
  const funnel = FUNNEL.map((st, i) => ({ label: titleCase(st.replace("_", " ")), value: reached(i), tone: (i === FUNNEL.length - 1 ? "green" : i === 0 ? "gold" : "maroon") as "green" | "gold" | "maroon" }));
  const [pendingVerif, shortlisted, activeStudents, programs, paymentsMonth, invoicesDue, sessionsToday, examsWeek, openTickets, transitions, sampleEnrolments, health] = await Promise.all([
    db.from("applications").select("id", { count: "exact", head: true }).in("status", ["APPLICANT", "VERIFIED"]),
    db.from("applications").select("id", { count: "exact", head: true }).eq("status", "SHORTLISTED"),
    db.from("enrolments").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    db.from("programs").select("id, code, name").eq("active", true).order("code"),
    db.from("payments").select("amount").eq("status", "captured").gte("created_at", monthStart),
    db.from("invoices").select("amount").in("status", ["due", "overdue"]),
    db.from("sessions").select("id", { count: "exact", head: true }).gte("starts_at", dayStart).lte("starts_at", dayEnd).neq("status", "cancelled"),
    db.from("exams").select("id", { count: "exact", head: true }).gte("starts_at", now.toISOString()).lte("starts_at", weekEnd),
    db.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    db.from("status_transitions").select("id, entity_type, entity_id, from_status, to_status, reason, created_at, actor:actor_id(full_name)").order("created_at", { ascending: false }).limit(10),
    db.from("enrolments").select("student_id").in("status", ["ACTIVE", "ENROLLED"]).limit(5000),
    fetchHealth(),
  ]);

  const programRows = programs.data ?? [];
  const perProgram = await Promise.all(
    programRows.map(async (p) => {
      const { count } = await db.from("enrolments").select("id", { count: "exact", head: true }).eq("program_id", p.id).in("status", ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"]);
      return { name: p.code, value: count ?? 0 };
    }),
  );

  const feeCollected = (paymentsMonth.data ?? []).reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const feeDue = (invoicesDue.data ?? []).reduce((s, r) => s + Number(r.amount ?? 0), 0);

  // At-risk sample: run dropout_risk on the 20 most recent active learners.
  let atRisk = 0;
  const sample = sampleEnrolments.data ?? [];
  if (sample.length) {
    const risks = await riskMap(db, sample.map((e) => e.student_id));
    atRisk = [...risks.values()].filter((r) => r.level !== "low").length;
  }

  const tiles = [
    ...(ADMISSIONS_ENABLED ? [{ title: "Admissions", description: "Verify, shortlist, enrol", href: "/admin/admissions", icon: FolderKanban, image: "/brand/ssu-iconic-building-wide.webp" }] : [{ title: "Analytics", description: "Progress of every learner per programme", href: "/admin/analytics", icon: FolderKanban, image: "/brand/ssu-iconic-building-wide.webp" }]),
    { title: "Students", description: "360° profiles, bulk import", href: "/admin/students", icon: Users, image: "/brand/ssu-iconic-building-wide.webp" },
    { title: "Programs", description: "Program & curriculum builder", href: "/admin/programs", icon: Layers, image: "/brand/ssu-iconic-building-wide.webp" },
    { title: "Batches", description: "Intakes, semesters, calendar", href: "/admin/batches", icon: Building2 },
    { title: "Timetable", description: "Weekly grid, sessions", href: "/admin/timetable", icon: CalendarDays },
    { title: "Exams", description: "Schedules, papers, proctoring", href: "/admin/exams", icon: FileText, image: "/brand/ssu-iconic-building-wide.webp" },
    { title: "Results & Promotion", description: "Process, publish, promote", href: "/admin/results", icon: Award },
    { title: "Fees & Refunds", description: "Invoices, ledgers, refunds", href: "/admin/fees", icon: Wallet, tone: "gold" as const },
    { title: "Mentors", description: "Load & assignment", href: "/admin/mentors", icon: GraduationCap },
    { title: "Users & Roles", description: "Staff accounts", href: "/admin/users", icon: UserCog },
    { title: "Announcements", description: "Dashboard, email, SMS", href: "/admin/announcements", icon: Megaphone },
    { title: "Reports", description: "CSV / XLSX / PDF exports", href: "/admin/reports", icon: BarChart3, tone: "green" as const },
    { title: "Compliance (UGC)", description: "Checklist & policies", href: "/admin/compliance", icon: ShieldCheck, tone: "green" as const },
    { title: "Audit Logs", description: "Every action, every IP", href: "/admin/audit", icon: Eye },
    { title: "Support Tickets", description: "Learner helpdesk", href: "/admin/support", icon: LifeBuoy },
    { title: "Settings", description: "Branding, patterns, keys", href: "/admin/settings", icon: Settings },
  ];

  const transitionRows = (transitions.data ?? []) as unknown as { id: string; entity_type: string; entity_id: string; from_status: string | null; to_status: string; reason: string | null; created_at: string; actor: { full_name: string } | null }[];

  return (
    <div>
      <PageHeader title="OL Cell dashboard" subtitle={ADMISSIONS_ENABLED ? "One place to run every program: admissions, learners, academics, finance and compliance." : "One place to run every program: learners, academics, exams, finance and compliance."} icon={LayoutDashboard} image="/brand/ssu-iconic-building-wide.webp" />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {ADMISSIONS_ENABLED ? <StatCard label="Awaiting verification" value={pendingVerif.count ?? 0} icon={Inbox} href="/admin/admissions?status=APPLICANT" tone="gold" /> : <StatCard label="Programmes" value={perProgram.length} icon={Inbox} href="/admin/programs" tone="gold" />}
        {ADMISSIONS_ENABLED ? <StatCard label="Shortlisted · fee due" value={shortlisted.count ?? 0} icon={Clock} href="/admin/admissions?status=SHORTLISTED" /> : <StatCard label="Learner progress" value="View" icon={Clock} href="/admin/analytics" />}
        <StatCard label="Active students" value={activeStudents.count ?? 0} icon={Users} href="/admin/students?status=ACTIVE" tone="green" />
        <StatCard label="At-risk learners" value={atRisk} icon={AlertTriangle} hint={`of ${sample.length} active · medium or high`} href="/admin/students?risk=1" tone={atRisk ? "maroon" : "muted"} />
        <StatCard label="Sessions today" value={sessionsToday.count ?? 0} icon={Video} href="/admin/timetable" />
        <StatCard label="Exams this week" value={examsWeek.count ?? 0} icon={FileText} href="/admin/exams" />
        <StatCard label="Fee collected · month" value={inr(feeCollected)} icon={Wallet} hint={`Due: ${inr(feeDue)}`} href="/admin/fees" tone="gold" />
        <StatCard label="Open tickets" value={openTickets.count ?? 0} icon={LifeBuoy} href="/admin/support" tone={openTickets.count ? "maroon" : "muted"} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle className="text-base">Students by program</CardTitle><CardDescription>Current enrolments</CardDescription></CardHeader>
          <CardContent><MiniBarChart data={perProgram} /></CardContent>
        </Card>
        {ADMISSIONS_ENABLED ? (
          <Card className="lg:col-span-1" data-testid="admissions-funnel">
            <CardHeader><CardTitle className="text-base">Admissions funnel</CardTitle><CardDescription>Applications this year reaching each step</CardDescription></CardHeader>
            <CardContent><SimpleBars data={funnel} valueLabel="Applications" title="Admissions funnel" height={180} /></CardContent>
          </Card>
        ) : null}
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle className="text-base">Recent status changes</CardTitle><CardDescription>Applications & enrolments</CardDescription></CardHeader>
          <CardContent>
            {transitionRows.length === 0 ? (
              <EmptyState icon={Activity} title="No transitions yet" className="py-6" />
            ) : (
              <ul className="space-y-2">
                {transitionRows.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link href={t.entity_type === "application" ? (ADMISSIONS_ENABLED ? `/admin/admissions/${t.entity_id}` : "/admin/students") : `/admin/students/${t.entity_id}`} className="flex min-w-0 items-center gap-2 hover:underline">
                      <Pill tone={t.entity_type === "application" ? "gold" : "maroon"}>{t.entity_type === "application" ? "App" : "Enrol"}</Pill>
                      <span className="truncate text-xs text-muted-foreground">{t.from_status ?? "—"}</span>
                      <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                      <StatusBadge status={t.to_status} />
                    </Link>
                    <span className="shrink-0 text-xs text-muted-foreground" title={t.actor?.full_name ?? "system"}>{fromNow(t.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle className="text-base">System health</CardTitle><CardDescription>/api/health</CardDescription></CardHeader>
          <CardContent>
            {!health ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><XCircle className="h-4 w-4 text-destructive" /> Health endpoint unreachable (set NEXT_PUBLIC_APP_URL).</div>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  {health.status === "ok" ? <CheckCircle2 className="h-4 w-4 text-green" /> : <AlertTriangle className="h-4 w-4 text-destructive" />}
                  <span className="font-semibold capitalize">{health.status}</span>
                  <span className="text-xs text-muted-foreground">DB {health.db} · {health.latency_ms} ms · {health.region}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {Object.entries(health.adapters ?? {}).map(([k, v]) => (
                    <Pill key={k} tone={v === "mock" ? "muted" : "green"} title={`ADAPTER_${k.toUpperCase()}=${v}`}>{k}: {v}</Pill>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Section title="Manage" description="Everything in the OL Cell, one tap away.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((t) => <ActionTile key={t.href} {...t} />)}
        </div>
      </Section>
    </div>
  );
}
