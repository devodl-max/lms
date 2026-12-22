import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BarChart3, NotebookPen, Activity, Phone, Mail, MessageSquare, Video, ShieldAlert, CheckCircle2, type LucideIcon } from "lucide-react";
import { PageHeader, EmptyState, Section, LinkButton } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field } from "@/components/ui/input";
import { requireRole } from "@/lib/auth";
import { getLearner, interactionsFor, recentActivity } from "@/lib/mentor";
import { learnerInsights } from "@/lib/insights/learner";
import { LearnerView } from "@/components/insights/learner-view";
import { AdviceList } from "@/components/insights/advice";
import { cn, fmtDateTime, fromNow, titleCase } from "@/lib/utils";
import { escalateToAdmin } from "./actions";

export const metadata: Metadata = { title: "Learner progress" };
const CHANNEL_ICON: Record<string, LucideIcon> = { call: Phone, email: Mail, chat: MessageSquare, meeting: Video };

export default async function LearnerPage({ params, searchParams }: PageProps<"/mentor/learners/[studentId]">) {
  const user = await requireRole("mentor");
  const { studentId } = await params;
  const sp = await searchParams;
  const learner = await getLearner(user.id, studentId);
  if (!learner) notFound();
  const [insights, activity, interactions] = await Promise.all([
    learnerInsights(learner.id, true),
    recentActivity(learner.id),
    interactionsFor(user.id, learner.id, 20),
  ]);
  if (!insights) notFound();
  return (
    <>
      <PageHeader title={learner.full_name} subtitle={learner.enrolment ? `${learner.enrolment.program_code} · ${learner.enrolment.batch_label} · Semester ${learner.enrolment.current_semester} · ${learner.enrolment.enrolment_id}` : "No active enrolment"} icon={BarChart3} crumbs={[{ label: "My learners", href: "/mentor/learners" }, { label: learner.full_name }]}
        actions={<><LinkButton href={`/mentor/interactions?student=${learner.id}`} variant="gold"><NotebookPen /> Log interaction</LinkButton><LinkButton href="#escalate" variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20"><ShieldAlert /> Escalate</LinkButton></>} />

      {sp.escalated ? <div className="mb-4 flex items-center gap-2 rounded-xl bg-green/10 p-3 text-sm font-semibold text-green"><CheckCircle2 className="h-4 w-4" /> Escalation sent to the OL Cell. A support ticket was created and admins notified.</div> : null}
      {typeof sp.error === "string" ? <div className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{sp.error}</div> : null}

      <LearnerView d={insights} audience="staff" extra={<AdviceList studentId={learner.id} viewer="mentor" />} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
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
