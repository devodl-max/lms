import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BarChart3, NotebookPen, AlertTriangle, Activity, BookOpen, Phone, Mail, MessageSquare, Video, ShieldAlert, CheckCircle2, type LucideIcon } from "lucide-react";
import { PageHeader, EmptyState, Section, StatCard, LinkButton } from "@/components/ui/blocks";
import { Avatar, Progress } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field } from "@/components/ui/input";
import { requireRole } from "@/lib/auth";
import { getLearner, interactionsFor, recentActivity, subjectProgress } from "@/lib/mentor";
import { cn, fmtDateTime, fromNow, pct, titleCase } from "@/lib/utils";
import { RiskPill } from "@/components/mentor/risk-pill";
import { escalateToAdmin } from "./actions";

export const metadata: Metadata = { title: "Learner progress" };
const CHANNEL_ICON: Record<string, LucideIcon> = { call: Phone, email: Mail, chat: MessageSquare, meeting: Video };

export default async function LearnerPage({ params, searchParams }: PageProps<"/mentor/learners/[studentId]">) {
  const user = await requireRole("mentor");
  const { studentId } = await params;
  const sp = await searchParams;
  const learner = await getLearner(user.id, studentId);
  if (!learner) notFound();
  const [progress, activity, interactions] = await Promise.all([
    learner.enrolment ? subjectProgress(learner.id, learner.enrolment.program_id, learner.enrolment.current_semester) : Promise.resolve([]),
    recentActivity(learner.id),
    interactionsFor(user.id, learner.id, 20),
  ]);
  const overall = progress.length ? Math.round(progress.reduce((s, p) => s + p.pct, 0) / progress.length) : 0;
  return (
    <>
      <PageHeader title={learner.full_name} subtitle={learner.enrolment ? `${learner.enrolment.program_code} · ${learner.enrolment.batch_label} · Semester ${learner.enrolment.current_semester} · ${learner.enrolment.enrolment_id}` : "No active enrolment"} icon={BarChart3} crumbs={[{ label: "My learners", href: "/mentor/learners" }, { label: learner.full_name }]}
        actions={<><LinkButton href={`/mentor/interactions?student=${learner.id}`} variant="gold"><NotebookPen /> Log interaction</LinkButton><LinkButton href="#escalate" variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20"><ShieldAlert /> Escalate</LinkButton></>} />

      {sp.escalated ? <div className="mb-4 flex items-center gap-2 rounded-xl bg-green/10 p-3 text-sm font-semibold text-green"><CheckCircle2 className="h-4 w-4" /> Escalation sent to the OL Cell. A support ticket was created and admins notified.</div> : null}
      {typeof sp.error === "string" ? <div className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{sp.error}</div> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="ssu-card flex items-center gap-4 p-4"><Avatar src={learner.photo_url} name={learner.full_name} size="lg" /><div className="min-w-0"><div className="truncate font-semibold">{learner.full_name}</div><div className="truncate text-xs text-muted-foreground">{learner.email}</div><div className="text-xs text-muted-foreground">{learner.mobile}</div>{learner.enrolment ? <StatusBadge status={learner.enrolment.status} className="mt-1" /> : null}</div></div>
        <div className="ssu-card p-4"><div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Dropout risk</div><RiskPill level={learner.risk.level} score={learner.risk.score} /><ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">{learner.risk.reasons.length ? learner.risk.reasons.map((r) => <li key={r} className="flex items-center gap-1"><AlertTriangle className="h-3 w-3 text-gold" />{r}</li>) : <li>No flags</li>}</ul></div>
        <StatCard label="Attendance" value={learner.attendance_pct === null ? "—" : pct(learner.attendance_pct)} icon={Video} tone={learner.attendance_pct !== null && learner.attendance_pct < 75 ? "gold" : "green"} hint={`Last login ${learner.last_login_at ? fromNow(learner.last_login_at) : "never"}`} />
        <StatCard label="Content completed" value={pct(overall)} icon={BookOpen} hint={`Quiz average ${learner.quiz_avg === null ? "—" : pct(learner.quiz_avg)}`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Section title="Subject progress" description="Content items completed per subject (four-quadrant content).">
            {progress.length === 0 ? (
              <EmptyState icon={BookOpen} title="No subjects yet" description="Subjects appear once the curriculum is published for this semester." />
            ) : (
              <ul className="space-y-3 rounded-2xl border bg-card p-4">
                {progress.map((p) => (
                  <li key={p.id}>
                    <div className="mb-1 flex items-center justify-between text-sm"><span className="font-medium"><span className="mr-2 rounded bg-sand px-1.5 py-0.5 font-mono text-xs text-maroon">{p.code}</span>{p.name}</span><span className="font-mono text-xs text-muted-foreground">{p.completed}/{p.total} · {pct(p.pct)}</span></div>
                    <Progress value={p.pct} tone={p.pct >= 70 ? "green" : p.pct >= 30 ? "gold" : "maroon"} aria-label={`${p.name} progress`} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Recent activity">
            {activity.length === 0 ? (
              <EmptyState icon={Activity} title="No activity recorded" description="Logins, content views and quiz attempts will show here." />
            ) : (
              <ul className="divide-y rounded-2xl border bg-card text-sm">
                {activity.map((a, i) => (
                  <li key={i} className="flex items-center gap-3 px-4 py-2"><Activity className="h-4 w-4 text-primary" /><span className="flex-1">{titleCase(a.action.replace(/\./g, " "))}{a.entity_type ? <span className="text-muted-foreground"> · {a.entity_type}</span> : null}</span><span className="text-xs text-muted-foreground">{fromNow(a.created_at)}</span></li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Interactions" actions={<Link href={`/mentor/interactions?student=${learner.id}`} className="text-sm font-semibold text-primary">+ Log</Link>}>
            {interactions.length === 0 ? (
              <EmptyState icon={NotebookPen} title="No interactions yet" description="Log your first call, email, chat or meeting." />
            ) : (
              <ol className="relative ml-3 space-y-4 border-l pl-5">
                {interactions.map((it) => { const Icon = CHANNEL_ICON[it.channel] ?? NotebookPen; return (
                  <li key={it.id} className="relative">
                    <span className={cn("absolute -left-[31px] top-0 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-background", it.escalated ? "bg-destructive text-white" : "bg-primary text-white")}><Icon className="h-3 w-3" /></span>
                    <div className="text-sm font-semibold">{titleCase(it.channel)}{it.escalated ? <span className="ml-2 rounded-full bg-destructive/10 px-2 text-xs text-destructive">escalated</span> : null}</div>
                    {it.note ? <div className="text-sm text-muted-foreground">{it.note}</div> : null}
                    <div className="text-xs text-muted-foreground">{fmtDateTime(it.occurred_at)}</div>
                  </li>
                ); })}
              </ol>
            )}
          </Section>
          <Section title="Escalate to admin" description="Creates a support ticket for the OL Cell and notifies all admins.">
            <form id="escalate" action={escalateToAdmin} className="space-y-3 rounded-2xl border border-destructive/30 bg-card p-4">
              <input type="hidden" name="studentId" value={learner.id} />
              <Field label="Subject" required><Input name="subject" placeholder="e.g. Not reachable for 3 weeks, fee dues" required /></Field>
              <Field label="Details" required><Textarea name="body" rows={4} placeholder="What you tried, what the learner said, what you need from the OL Cell." required /></Field>
              <Button type="submit" variant="destructive" className="w-full"><ShieldAlert /> Escalate to admin</Button>
            </form>
          </Section>
        </div>
      </div>
    </>
  );
}
