import Link from "next/link";
import { riskMap } from "@/lib/risk";
import { BookOpen, Users, Gavel, Video, UserX, Library, ListChecks, ClipboardList, FileText, MessageSquare, Megaphone, BarChart3, AlertTriangle, ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { mySubjects, myDistinctSubjects, mySubjectIds, platformSetting, requireFaculty } from "@/lib/faculty/guard";
import { PageHeader, StatCard, ActionTile, Section, EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtTime, fmtDate, cn } from "@/lib/utils";

export default async function FacultyDashboard() {
  const user = await requireFaculty();
  const supabase = await createClient();
  const [rows, subjects, ids] = await Promise.all([mySubjects(), myDistinctSubjects(), mySubjectIds()]);
  const threshold = Number(await platformSetting("inactive_days_threshold", 7)) || 7;

  // Students across my subjects (program + assigned batches)
  const programIds = [...new Set(subjects.map((s) => s.program_id))];
  const batchIds = [...new Set(rows.map((r) => r.batch_id).filter((b): b is string => !!b))];
  let enrolQ = supabase.from("enrolments").select("student_id").in("program_id", programIds.length ? programIds : ["00000000-0000-0000-0000-000000000000"]).not("status", "in", "(WITHDRAWN,SUSPENDED)").limit(2000);
  if (batchIds.length) enrolQ = enrolQ.in("batch_id", batchIds);
  const { data: enrol } = await enrolQ;
  const studentIds = [...new Set((enrol ?? []).map((e) => e.student_id))];

  const now = new Date();
  const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
  const weekEnd = new Date(dayStart); weekEnd.setDate(weekEnd.getDate() + 7);
  const cutoff = new Date(now.getTime() - threshold * 86400000).toISOString();

  const [pendingEval, todaySessions, weekCount, inactiveCount] = await Promise.all([
    ids.length ? supabase.from("evaluations").select("id, exam_attempts!inner(exams!inner(subject_id))", { count: "exact", head: true }).in("status", ["submitted", "re_evaluation"]).in("exam_attempts.exams.subject_id", ids) : Promise.resolve({ count: 0 }),
    supabase.from("sessions").select("id, title, starts_at, ends_at, join_url, provider, status, is_guest_session, guest_name, subject:subjects(code, name)").eq("faculty_id", user.id).gte("starts_at", dayStart.toISOString()).lt("starts_at", dayEnd.toISOString()).neq("status", "cancelled").order("starts_at"),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("faculty_id", user.id).gte("starts_at", now.toISOString()).lt("starts_at", weekEnd.toISOString()).neq("status", "cancelled"),
    studentIds.length ? supabase.from("profiles").select("id", { count: "exact", head: true }).in("id", studentIds.slice(0, 1000)).or(`last_login_at.is.null,last_login_at.lt.${cutoff}`) : Promise.resolve({ count: 0 }),
  ]);

  // At-risk: every learner of my subjects, scored in one call; the five highest are shown.
  const risks = await riskMap(supabase, studentIds);
  const riskAll = [...risks.entries()].map(([id, r]) => ({ id, ...r })).filter((r) => r.level !== "low").sort((a, b) => b.score - a.score);
  const risk = riskAll.slice(0, 5);
  const { data: riskProfiles } = risk.length ? await supabase.from("profiles").select("id, full_name").in("id", risk.map((r) => r.id)) : { data: [] };
  const pname = new Map((riskProfiles ?? []).map((p) => [p.id, p.full_name]));

  const tiles = [
    { title: "My Subjects", description: "Curriculum & content", icon: BookOpen, href: "/faculty/subjects", image: "/brand/ssu-iconic-building-wide.webp" },
    { title: "Question Bank", description: "All question types", icon: Library, href: "/faculty/questions" },
    { title: "Quizzes", description: "Builder & checkpoints", icon: ListChecks, href: "/faculty/quizzes" },
    { title: "Assignments", description: "Rubrics & Turnitin", icon: ClipboardList, href: "/faculty/assignments" },
    { title: "Question Papers", description: "Randomised sets", icon: FileText, href: "/faculty/papers" },
    { title: "Evaluation", description: "Moderation queue", icon: Gavel, href: "/faculty/evaluation", tone: "gold" as const },
    { title: "Class Sessions", description: "Join, attendance, recordings", icon: Video, href: "/faculty/sessions", image: "/brand/ssu-iconic-building-wide.webp" },
    { title: "Discussion Forum", description: "Moderate discussions", icon: MessageSquare, href: "/faculty/forums" },
    { title: "Announcements", description: "Dashboard / email / SMS", icon: Megaphone, href: "/faculty/announcements" },
    { title: "Analytics", description: "Engagement & risk", icon: BarChart3, href: "/faculty/analytics", tone: "green" as const },
  ];

  return (
    <div>
      <PageHeader title={`Welcome, ${user.full_name || "Faculty"}`} subtitle="Your teaching workspace: content, assessment, live classes and learner analytics." icon={BookOpen} image="/brand/ssu-iconic-building-wide.webp" />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="My subjects" value={subjects.length} icon={BookOpen} href="/faculty/subjects" />
        <StatCard label="Students" value={studentIds.length} icon={Users} tone="gold" href="/faculty/analytics" />
        <StatCard label="Pending evaluations" value={pendingEval.count ?? 0} icon={Gavel} tone={pendingEval.count ? "maroon" : "muted"} href="/faculty/evaluation" />
        <StatCard label="Sessions" value={`${todaySessions.data?.length ?? 0} / ${weekCount.count ?? 0}`} hint="today / this week" icon={Video} tone="green" href="/faculty/sessions" />
        <StatCard label={`Inactive > ${threshold} days`} value={inactiveCount.count ?? 0} icon={UserX} tone={inactiveCount.count ? "maroon" : "muted"} href="/faculty/analytics#inactive" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title="Today's classes" description={fmtDate(now, "EEEE, d MMM yyyy")}>
            {(todaySessions.data?.length ?? 0) === 0 ? (
              <EmptyState icon={Video} title="No classes today" description="Upcoming sessions appear here with a Join link." action={<Button asChild variant="outline" size="sm"><Link href="/faculty/sessions">View schedule</Link></Button>} />
            ) : (
              <ul className="space-y-2">
                {todaySessions.data!.map((s) => {
                  const live = new Date(s.starts_at) <= now && new Date(s.ends_at) >= now;
                  return (
                    <li key={s.id} className="ssu-card flex flex-wrap items-center gap-3 p-4">
                      <div className={cn("flex h-12 w-16 shrink-0 flex-col items-center justify-center rounded-xl text-xs font-bold", live ? "bg-green text-white" : "bg-primary/10 text-primary")}>
                        <span>{fmtTime(s.starts_at)}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{s.title ?? s.subject?.name}</div>
                        <div className="text-xs text-muted-foreground">{s.subject?.code} · {fmtTime(s.starts_at)} – {fmtTime(s.ends_at)} · {s.provider}{s.is_guest_session ? ` · Guest: ${s.guest_name}` : ""}</div>
                      </div>
                      {live ? <Badge variant="success">Live</Badge> : <Badge variant="muted">{s.status}</Badge>}
                      {s.join_url ? <Button asChild size="sm" variant={live ? "success" : "default"}><a href={s.join_url} target="_blank" rel="noreferrer"><ExternalLink /> Join as co-organiser</a></Button> : <Button asChild size="sm" variant="outline"><Link href="/faculty/sessions">Set link</Link></Button>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
        <div>
          <Section title="At-risk learners" description={riskAll.length ? `${riskAll.length} of ${studentIds.length} learners need attention` : "Dropout risk across your learners"}>
            {risk.length === 0 ? (
              <EmptyState icon={AlertTriangle} title="No learners at risk" description="Scores are computed from logins, attendance, quizzes and overdue work." />
            ) : (
              <ul className="space-y-2">
                {risk.map((r) => (
                  <li key={r.id} className="ssu-card flex items-center gap-3 p-3" data-testid="risk-row">
                    <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold", r.level === "high" ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-ink")}>{r.score}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{pname.get(r.id) ?? "Student"}</div>
                      <div className="truncate text-xs text-muted-foreground">{r.reasons.join(" · ") || "—"}</div>
                    </div>
                  </li>
                ))}
                <li><Button asChild variant="link" size="sm"><Link href="/faculty/analytics#risk">Full at-risk list →</Link></Button></li>
              </ul>
            )}
          </Section>
        </div>
      </div>

      <Section title="Workspace">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {tiles.map((t) => <ActionTile key={t.href} {...t} />)}
        </div>
      </Section>
    </div>
  );
}
