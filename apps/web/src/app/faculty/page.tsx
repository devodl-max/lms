import Link from "next/link";
import {
  BookOpen, Users, Gavel, Video, UserX, ListChecks, MessagesSquare, AlertTriangle, ExternalLink, KanbanSquare, LifeBuoy, HelpCircle,
  GraduationCap, FileCheck2, CalendarDays, Compass, Library, ClipboardList, Megaphone, BarChart3, HeartHandshake,
} from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { mySubjectIds, requireFaculty } from "@/lib/faculty/guard";
import { myRoster } from "@/lib/faculty/roster";
import { isOverdue } from "@/lib/tasks";
import { PageHeader, Section, EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tile, BarList, StackBar } from "@/components/viz";
import { fmtTime, fmtDate, cn, fromNow, firstName } from "@/lib/utils";

export const dynamic = "force-dynamic";
const DAY = 86_400_000;

const LINKS = [
  { href: "/faculty/subjects", label: "Subjects & content", icon: BookOpen },
  { href: "/faculty/quizzes", label: "Quizzes", icon: ListChecks },
  { href: "/faculty/questions", label: "Question bank", icon: Library },
  { href: "/faculty/question-papers", label: "Question papers", icon: FileCheck2 },
  { href: "/faculty/assignments", label: "Assignments", icon: ClipboardList },
  { href: "/faculty/evaluation", label: "Evaluation", icon: Gavel },
  { href: "/faculty/sessions", label: "Classes", icon: Video },
  { href: "/faculty/announcements", label: "Announcements", icon: Megaphone },
  { href: "/faculty/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/faculty/calendar", label: "Calendar", icon: CalendarDays },
];

/** Teacher home: pick a programme, then see its subjects, learners, discussions and what needs doing today. */
// Default programme: the one with the most learners needing attention, then the most learners.
function busiest(ids: string[], rows: { programId: string | null; risk: { level: string } }[]): string | null {
  const score = (id: string) => rows.reduce((n, r) => n + (r.programId === id ? (r.risk.level !== "low" ? 1000 : 1) : 0), 0);
  return ids.reduce<string | null>((best, id) => (best === null || score(id) > score(best) ? id : best), null);
}

export default async function FacultyDashboard({ searchParams }: PageProps<"/faculty">) {
  const user = await requireFaculty();
  const sp = await searchParams;
  const db = createAdminClient();
  const [{ programs, rows }, allIds] = await Promise.all([myRoster(), mySubjectIds()]);
  const program = typeof sp.program === "string" && programs.some((p) => p.id === sp.program) ? sp.program : busiest(programs.map((p) => p.id), rows);
  const prog = programs.find((p) => p.id === program) ?? null;
  const subjectIds = prog ? prog.subjects.map((s) => s.id) : allIds;
  const learners = rows.filter((r) => !program || r.programId === program);

  const now = new Date();
  const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart.getTime() + DAY);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const sids = subjectIds.length ? subjectIds : none;
  const [threads, newThreads, tickets, tasks, pendingEval, today, papers, advice] = await Promise.all([
    db.from("forum_threads").select("id", { count: "exact", head: true }).in("subject_id", sids),
    db.from("forum_threads").select("id, title, reply_count, created_at, subject_id").in("subject_id", sids).gte("created_at", new Date(now.getTime() - 7 * DAY).toISOString()).order("created_at", { ascending: false }).limit(4),
    db.from("support_tickets").select("id", { count: "exact", head: true }).in("subject_id", sids).not("status", "in", "(resolved,closed)"),
    db.from("staff_tasks").select("id, title, status, due_at, category, link").eq("assignee_id", user.id).neq("status", "done").order("due_at", { ascending: true, nullsFirst: false }).limit(200),
    db.from("evaluations").select("id, exam_attempts!inner(exams!inner(subject_id))", { count: "exact", head: true }).in("status", ["submitted", "re_evaluation"]).in("exam_attempts.exams.subject_id", sids),
    db.from("sessions").select("id, title, starts_at, ends_at, join_url, provider, status, subject:subjects(code, name)").eq("faculty_id", user.id).gte("starts_at", dayStart.toISOString()).lt("starts_at", dayEnd.toISOString()).neq("status", "cancelled").order("starts_at"),
    db.from("question_papers").select("status").in("subject_id", sids),
    db.from("mentor_advice").select("id", { count: "exact", head: true }).eq("faculty_id", user.id).eq("status", "open"),
  ]);
  const open = tasks.data ?? [];
  const doubts = open.filter((t) => t.category === "doubt").length;
  const late = open.filter((t) => isOverdue(t)).length;
  const atRisk = learners.filter((r) => r.risk.level !== "low");
  const away = learners.filter((r) => !r.lastLogin || now.getTime() - Date.parse(r.lastLogin) > 7 * DAY);
  const qp = papers.data ?? [];
  const sub = new Map((prog?.subjects ?? []).map((s) => [s.id, s.code]));

  return (
    <div>
      <PageHeader title={`Welcome, ${firstName(user.full_name, "Teacher")}`} subtitle="Pick a programme to see its subjects, learners and what needs you today." icon={BookOpen} image="/brand/ssu-iconic-building-wide.webp"
        actions={<Button asChild variant="gold" size="sm"><Link href="/faculty/guide"><Compass /> LMS Guide</Link></Button>} />

      {!programs.length ? <EmptyState icon={BookOpen} title="No subjects assigned yet" description="The admin assigns subjects to you. They appear here straight away." /> : (
        <nav aria-label="Programme" className="mb-5 flex flex-wrap gap-2" data-testid="program-picker">
          {programs.map((p) => (
            <Link key={p.id} href={`/faculty?program=${p.id}`} aria-current={program === p.id ? "page" : undefined} className={cn("flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm transition", program === p.id ? "border-primary bg-primary text-primary-foreground shadow" : "bg-card hover:border-primary/50")}>
              <GraduationCap className="h-4 w-4" aria-hidden /><b>{p.code}</b><span className="opacity-80">{p.students} learners</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Tile icon={BookOpen} value={subjectIds.length} label="Subjects" tone={2} href="/faculty/subjects" />
        <Tile icon={Users} value={learners.length} label="Learners" tone={4} href={`/faculty/students?program=${program ?? ""}`} />
        <Tile icon={AlertTriangle} value={atRisk.length} label="Need attention" tone={1} href={`/faculty/students?program=${program ?? ""}&risk=1`} testId="tile-at-risk" />
        <Tile icon={UserX} value={away.length} label="Away 7+ days" tone={3} href={`/faculty/students?program=${program ?? ""}&away=1`} />
        <Tile icon={MessagesSquare} value={threads.count ?? 0} label="Forum threads" hint={newThreads.data?.length ? `${newThreads.data.length} new this week` : undefined} tone={2} href="/faculty/forums" testId="tile-forum" />
        <Tile icon={HelpCircle} value={doubts} label="Doubts to answer" tone={3} href="/faculty/doubts" />
        <Tile icon={LifeBuoy} value={tickets.count ?? 0} label="Open tickets" tone={1} href="/helpcenter?tab=team" />
        <Tile icon={Gavel} value={pendingEval.count ?? 0} label="Scripts to mark" tone={4} href="/faculty/evaluation" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section title="Today's classes" description={fmtDate(now, "EEEE, d MMM yyyy")} actions={<Link href="/faculty/calendar" className="text-sm font-semibold text-primary">Calendar →</Link>}>
            {!(today.data ?? []).length ? <EmptyState icon={Video} title="No classes today" /> : (
              <ul className="space-y-2">{today.data!.map((s) => {
                const live = new Date(s.starts_at) <= now && new Date(s.ends_at) >= now;
                return (
                  <li key={s.id} className="ssu-card flex flex-wrap items-center gap-3 p-3">
                    <span className={cn("flex h-11 w-16 shrink-0 items-center justify-center rounded-xl text-xs font-bold", live ? "bg-green text-white" : "bg-primary/10 text-primary")}>{fmtTime(s.starts_at)}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.title ?? s.subject?.name}</span><span className="text-xs text-muted-foreground">{s.subject?.code} · until {fmtTime(s.ends_at)}</span></span>
                    {live ? <Badge variant="success">Live</Badge> : null}
                    {s.join_url ? <Button asChild size="sm" variant={live ? "success" : "outline"}><a href={s.join_url} target="_blank" rel="noreferrer"><ExternalLink /> Join</a></Button> : null}
                  </li>
                );
              })}</ul>
            )}
          </Section>

          <div className="grid gap-5 md:grid-cols-2">
            <Section title="My tasks" actions={<Link href="/faculty/tasks" className="text-sm font-semibold text-primary">Board →</Link>}>
              <div className="ssu-card space-y-2 p-4">
                <div className="flex items-baseline gap-2"><KanbanSquare className="h-5 w-5 text-primary" aria-hidden /><b className="text-2xl">{open.length}</b><span className="text-sm text-muted-foreground">open{late ? <>, <b className="text-destructive">{late} overdue</b></> : null}</span></div>
                <ul className="space-y-1 text-sm">{open.slice(0, 4).map((t) => <li key={t.id} className="flex gap-2"><Link href={t.link ?? "/faculty/tasks"} className="min-w-0 flex-1 truncate hover:underline">{t.title}</Link>{t.due_at ? <span className={cn("shrink-0 text-xs", isOverdue(t) ? "font-semibold text-destructive" : "text-muted-foreground")}>{fmtDate(t.due_at, "d MMM")}</span> : null}</li>)}</ul>
              </div>
            </Section>
            <Section title="Discussion forum" actions={<Link href="/faculty/forums" className="text-sm font-semibold text-primary">Open →</Link>}>
              <div className="ssu-card p-4">
                {!(newThreads.data ?? []).length ? <p className="text-sm text-muted-foreground">No new threads this week.</p> : <ul className="space-y-1.5 text-sm">{newThreads.data!.map((t) => <li key={t.id} className="flex gap-2"><Link href={`/faculty/forums/${t.id}`} className="min-w-0 flex-1 truncate hover:underline">{t.title}</Link><span className="shrink-0 text-xs text-muted-foreground">{sub.get(t.subject_id ?? "") ?? ""} · {t.reply_count} · {fromNow(t.created_at)}</span></li>)}</ul>}
              </div>
            </Section>
          </div>

          {prog ? (
            <Section title={`${prog.code} subjects`}>
              <div className="ssu-card p-4"><BarList rows={prog.subjects.map((s) => ({ label: `${s.code} · ${s.name}`, value: learners.filter((l) => l.semester === s.semester).length, note: s.semester ? `Sem ${s.semester}` : undefined, href: `/faculty/subjects/${s.id}`, tone: 2 as const }))} unit=" learners" /></div>
            </Section>
          ) : null}
        </div>

        <div className="space-y-5">
          <Section title="Learners needing attention" description={atRisk.length ? `${atRisk.length} of ${learners.length} learners need attention · open one to advise their mentor` : undefined}>
            {!atRisk.length ? <EmptyState icon={AlertTriangle} title="All on track" /> : (
              <ul className="space-y-2" data-testid="at-risk">
                {atRisk.slice(0, 6).map((r) => (
                  <li key={r.id}><Link href={`/faculty/students/${r.id}`} className="ssu-card flex items-center gap-3 p-3 hover:shadow-md" data-testid="risk-row">
                    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold", r.risk.level === "high" ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-ink")}>{r.risk.score}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.name}</span><span className="block truncate text-xs text-muted-foreground">{r.risk.reasons.join(" · ") || "—"}</span></span>
                    <HeartHandshake className="h-4 w-4 shrink-0 text-primary" aria-label="Advise mentor" />
                  </Link></li>
                ))}
                {atRisk.length > 6 ? <li><Link className="text-sm font-semibold text-primary" href={`/faculty/students?program=${program ?? ""}&risk=1`}>All {atRisk.length} →</Link></li> : null}
              </ul>
            )}
            {advice.count ? <p className="mt-2 text-xs text-muted-foreground">{advice.count} advice note{advice.count > 1 ? "s" : ""} still open with mentors.</p> : null}
          </Section>
          <Section title="Question papers" actions={<Link href="/faculty/question-papers" className="text-sm font-semibold text-primary">Open →</Link>}>
            <div className="ssu-card p-4">{qp.length ? <StackBar label="Question papers by status" parts={[{ label: "Draft", value: qp.filter((x) => x.status === "draft" || x.status === "changes_requested").length, tone: 3 }, { label: "Being checked", value: qp.filter((x) => x.status === "in_evaluation" || x.status === "evaluated").length, tone: 2 }, { label: "Approved", value: qp.filter((x) => x.status === "approved").length, tone: 4 }]} /> : <p className="text-sm text-muted-foreground">No papers yet.</p>}</div>
          </Section>
          <Section title="Quick links">
            <div className="grid grid-cols-2 gap-2">{LINKS.map((l) => <Link key={l.href} href={l.href} className="ssu-card flex items-center gap-2 p-2.5 text-sm font-medium hover:shadow-md"><l.icon className="h-4 w-4 text-primary" aria-hidden />{l.label}</Link>)}</div>
          </Section>
        </div>
      </div>
    </div>
  );
}
