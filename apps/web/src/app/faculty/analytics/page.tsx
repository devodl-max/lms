import Link from "next/link";
import { BarChart3, Users, Gauge, Rabbit, Turtle, AlertTriangle, MoonStar, MessagesSquare, Star, Download, Activity, Upload, Gavel, Video } from "lucide-react";
import { mySubjects, myDistinctSubjects } from "@/lib/faculty/guard";
import { subjectAnalytics, facultyActivity } from "@/lib/faculty/analytics";
import { requireRole } from "@/lib/auth";
import { PageHeader, EmptyState, StatCard, Section, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/primitives";
import { fmtDate, titleCase, cn } from "@/lib/utils";
import { DistributionChart, ConsumptionChart, AttendanceChart } from "./charts";

export const maxDuration = 60;

function ExportLink({ report, subject, batch, label = "CSV" }: { report: string; subject: string; batch?: string; label?: string }) {
  const qs = new URLSearchParams({ report, subject, ...(batch ? { batch } : {}) });
  return (
    <span className="flex gap-1">
      <Button asChild size="sm" variant="ghost"><a href={`/api/faculty/export?${qs}&format=csv`}><Download /> {label}</a></Button>
      <Button asChild size="sm" variant="ghost"><a href={`/api/faculty/export?${qs}&format=xlsx`}>XLSX</a></Button>
    </span>
  );
}

const LEVEL_TONE: Record<string, string> = { high: "bg-destructive/10 text-destructive", medium: "bg-gold/20 text-ink", low: "bg-green/10 text-green" };

/** Faculty analytics: learner speed, engagement, at-risk, inactivity, consumption, assessment and feedback, with exports. */
export default async function FacultyAnalyticsPage({ searchParams }: PageProps<"/faculty/analytics">) {
  const user = await requireRole("faculty");
  const sp = await searchParams;
  const [subjects, assignments, mine] = await Promise.all([myDistinctSubjects(), mySubjects(), facultyActivity(user.id)]);
  if (!subjects.length) return <div><PageHeader title="Analytics" icon={BarChart3} /><EmptyState icon={BarChart3} title="No subjects assigned" description="Analytics appear once the OL Cell assigns you a subject." /></div>;

  const subjectId = typeof sp.subject === "string" && subjects.some((s) => s.id === sp.subject) ? sp.subject : subjects[0].id;
  const batches = assignments.filter((a) => a.subject.id === subjectId && a.batch).map((a) => a.batch!);
  const batchId = typeof sp.batch === "string" && batches.some((b) => b.id === sp.batch) ? sp.batch : "";
  const a = await subjectAnalytics(subjectId, batchId || null, { riskCap: 100 });
  const subject = subjects.find((s) => s.id === subjectId)!;
  const avgEngagement = a.engagement.length ? Math.round(a.engagement.reduce((s, e) => s + e.score, 0) / a.engagement.length) : 0;
  const fast = a.velocity.filter((v) => v.label === "fast");
  const slow = a.velocity.filter((v) => v.label === "slow");
  const avgAttendance = a.attendanceTrend.length ? Math.round(a.attendanceTrend.reduce((s, t) => s + t.pct, 0) / a.attendanceTrend.length) : 0;

  return (
    <div>
      <PageHeader title="Learner analytics" subtitle={`${subject.code} · ${subject.name}`} icon={BarChart3} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Analytics" }]} image="/brand/ssu-iconic-building-wide.webp" />

      <form className="ssu-card mb-6 flex flex-wrap items-end gap-2 p-3">
        <Select name="subject" defaultValue={subjectId} aria-label="Subject" className="w-auto min-w-52">{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select>
        <Select name="batch" defaultValue={batchId} aria-label="Batch" className="w-auto"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.intake_label}</option>)}</Select>
        <Button type="submit" variant="outline">Apply</Button>
        <span className="ml-auto"><ExportLink report="engagement" subject={subjectId} batch={batchId} label="Engagement" /></span>
      </form>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <StatCard label="Learners" value={a.students.length} icon={Users} />
        <StatCard label="Avg engagement" value={`${avgEngagement}`} icon={Gauge} tone="gold" hint="out of 100" />
        <StatCard label="Fast learners" value={fast.length} icon={Rabbit} tone="green" />
        <StatCard label="Slow learners" value={slow.length} icon={Turtle} tone={slow.length ? "gold" : "muted"} />
        <StatCard label="At risk" value={a.atRisk.length} icon={AlertTriangle} tone={a.atRisk.length ? "maroon" : "muted"} />
        <StatCard label={`Inactive ≥${a.inactiveThreshold}d`} value={a.inactive.length} icon={MoonStar} tone={a.inactive.length ? "gold" : "muted"} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Content consumption</CardTitle><CardDescription>Views and completions per chapter</CardDescription></div><ExportLink report="consumption" subject={subjectId} batch={batchId} /></CardHeader>
          <CardContent><ConsumptionChart data={a.consumption} /></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Attendance trend</CardTitle><CardDescription>Average {avgAttendance}% across {a.attendanceTrend.length} sessions</CardDescription></div><ExportLink report="attendance" subject={subjectId} batch={batchId} /></CardHeader>
          <CardContent><AttendanceChart data={a.attendanceTrend} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Quiz performance</CardTitle><CardDescription>{a.quizSummary.attempts} attempts · avg {Math.round(a.quizSummary.avg)}% · pass rate {Math.round(a.quizSummary.passRate)}%</CardDescription></CardHeader>
          <CardContent><DistributionChart data={a.quizDistribution} label="Attempts" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Assignment marks</CardTitle><CardDescription>Distribution of graded submissions</CardDescription></CardHeader>
          <CardContent><DistributionChart data={a.assignmentDistribution} color="#d99a3e" label="Submissions" /></CardContent>
        </Card>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Learner speed" description="Content completed vs batch median (fast ≥125%, slow ≤60%)" actions={<ExportLink report="velocity" subject={subjectId} batch={batchId} />}>
          {!a.velocity.length ? <EmptyState icon={Rabbit} title="No learner data yet" /> : (
            <Table><THead><TR><TH>Learner</TH><TH>Completed</TH><TH>Median</TH><TH>Pace</TH></TR></THead><TBody>
              {a.velocity.slice(0, 25).map((v) => (
                <TR key={v.student_id}><TD className="font-medium">{v.name}</TD><TD>{v.completed}</TD><TD>{v.median}</TD><TD><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", v.label === "fast" ? "bg-green/10 text-green" : v.label === "slow" ? "bg-gold/20 text-ink" : "bg-muted text-muted-foreground")}>{v.label === "fast" ? <Rabbit className="h-3 w-3" /> : v.label === "slow" ? <Turtle className="h-3 w-3" /> : null}{titleCase(v.label)}</span></TD></TR>
              ))}
            </TBody></Table>
          )}
        </Section>
        <Section title="At-risk learners" description="Dropout risk from logins, attendance, quiz scores and overdue work" actions={<ExportLink report="at_risk" subject={subjectId} batch={batchId} />}>
          {!a.atRisk.length ? <EmptyState icon={AlertTriangle} title="No learners at risk" description="Great — everyone is on track." /> : (
            <div className="space-y-2">
              {a.atRisk.slice(0, 15).map((r) => (
                <div key={r.id} className="ssu-card flex items-center gap-3 p-3">
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold", LEVEL_TONE[r.level])}>{r.score}</span>
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{r.name}</div><div className="truncate text-xs text-muted-foreground">{r.reasons.join(" · ")}</div></div>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", LEVEL_TONE[r.level])}>{titleCase(r.level)}</span>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section title="Engagement score" description="Content 30% · quizzes 30% · attendance 30% · forum 10%">
        {!a.engagement.length ? <EmptyState icon={Gauge} title="No learners yet" /> : (
          <Table><THead><TR><TH>Learner</TH><TH>Content</TH><TH>Quiz</TH><TH>Attendance</TH><TH>Forum</TH><TH className="w-48">Score</TH></TR></THead><TBody>
            {a.engagement.slice(0, 40).map((e) => (
              <TR key={e.id}><TD className="font-medium">{e.name}</TD><TD>{Math.round(e.content)}%</TD><TD>{Math.round(e.quiz)}%</TD><TD>{Math.round(e.attendance)}%</TD><TD>{Math.round(e.forum)}</TD><TD><div className="flex items-center gap-2"><Progress value={e.score} tone={e.score >= 60 ? "green" : e.score >= 35 ? "gold" : "maroon"} className="h-2" /><span className="w-8 text-right text-xs font-semibold">{e.score}</span></div></TD></TR>
            ))}
          </TBody></Table>
        )}
      </Section>

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Inactive learners</CardTitle><CardDescription>No login for {a.inactiveThreshold}+ days</CardDescription></div><ExportLink report="inactive" subject={subjectId} batch={batchId} /></CardHeader>
          <CardContent className="space-y-1.5">
            {!a.inactive.length ? <p className="text-sm text-muted-foreground">Everyone has logged in recently.</p> : a.inactive.slice(0, 10).map((s) => (
              <div key={s.id} className="flex items-center justify-between text-sm"><span className="truncate">{s.name}</span><span className="text-xs text-muted-foreground">{s.days >= 999 ? "never" : `${s.days}d · ${fmtDate(s.last_login_at)}`}</span></div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Forum activity</CardTitle><CardDescription>{a.forum.threads} threads · {a.forum.posts} posts</CardDescription></CardHeader>
          <CardContent className="space-y-1.5">
            {!a.forum.top.length ? <p className="text-sm text-muted-foreground">No posts yet.</p> : a.forum.top.map((t) => (
              <div key={t.name} className="flex items-center gap-2 text-sm"><MessagesSquare className="h-4 w-4 text-gold" /><span className="flex-1 truncate">{t.name}</span><span className="font-semibold">{t.posts}</span></div>
            ))}
            <Link href="/faculty/forums" className="block pt-1 text-xs text-primary underline">Moderate forums</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Student feedback</CardTitle><CardDescription>{a.feedback.responses} responses</CardDescription></div><ExportLink report="feedback" subject={subjectId} batch={batchId} /></CardHeader>
          <CardContent className="space-y-2">
            {!a.feedback.averages.length ? <p className="text-sm text-muted-foreground">No feedback yet.</p> : a.feedback.averages.map((f) => (
              <div key={f.key} className="flex items-center gap-2 text-sm"><span className="flex-1 truncate">{titleCase(f.key)}</span><Star className="h-4 w-4 fill-gold text-gold" /><span className="w-8 text-right font-semibold">{f.avg.toFixed(1)}</span></div>
            ))}
          </CardContent>
        </Card>
      </div>

      {a.questionDifficulty.length ? (
        <Section title="Hardest questions" description="Lowest correct rate first — candidates for revision content">
          <Table><THead><TR><TH>Question</TH><TH>Type</TH><TH>Attempts</TH><TH>Correct</TH></TR></THead><TBody>
            {a.questionDifficulty.slice(0, 10).map((q, i) => (
              <TR key={i}><TD className="max-w-md truncate">{q.question}</TD><TD>{titleCase(q.type)}</TD><TD>{q.attempts}</TD><TD><span className={cn("font-semibold", q.correctRate < 40 ? "text-destructive" : q.correctRate < 70 ? "text-ink" : "text-green")}>{Math.round(q.correctRate)}%</span></TD></TR>
            ))}
          </TBody></Table>
        </Section>
      ) : null}

      <Section title="My teaching activity this month" description={`Since ${fmtDate(mine.since)} — feeds faculty engagement monitoring`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Uploads & versions" value={mine.uploads} icon={Upload} />
          <StatCard label="Evaluations" value={mine.evaluations} icon={Gavel} tone="gold" />
          <StatCard label="Forum replies" value={mine.forumReplies} icon={MessagesSquare} tone="green" />
          <StatCard label="Quiz & questions" value={mine.quizzes} icon={Activity} />
          <StatCard label="Sessions & attendance" value={mine.sessions} icon={Video} tone="muted" />
        </div>
      </Section>
    </div>
  );
}
