import Link from "next/link";
import type { Metadata } from "next";
import { Users, AlertTriangle, NotebookPen, Video, MessageSquare, CalendarPlus, ArrowRight } from "lucide-react";
import { PageHeader, StatCard, ActionTile, EmptyState, Section } from "@/components/ui/blocks";
import { Progress, Avatar } from "@/components/ui/primitives";
import { requireRole } from "@/lib/auth";
import { getLearners, mentorCap, interactionsThisMonth, mentorSessions } from "@/lib/mentor";
import { cn, fmtDateTime, fromNow } from "@/lib/utils";

export const metadata: Metadata = { title: "Mentor dashboard" };

export default async function MentorDashboard() {
  const user = await requireRole("mentor");
  const [learners, cap, interactions, sessions] = await Promise.all([getLearners(user.id), mentorCap(), interactionsThisMonth(user.id), mentorSessions(user.id, true)]);
  const atRisk = learners.filter((l) => l.risk.level === "high");
  const medium = learners.filter((l) => l.risk.level === "medium");
  const loadPct = Math.min(100, Math.round((100 * learners.length) / cap));
  return (
    <>
      <PageHeader title={`Namaste, ${user.full_name.split(" ")[0] || "Mentor"}`} subtitle="Your learners, their risk flags and your next sessions." icon={Users} image="/brand/ssu-iconic-building-wide.webp" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="ssu-card p-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Users className="h-6 w-6" /></div>
            <div><div className="text-2xl font-bold leading-none">{learners.length}<span className="text-sm font-medium text-muted-foreground"> / {cap}</span></div><div className="mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">My learners</div></div>
          </div>
          <Progress value={loadPct} tone={loadPct > 90 ? "gold" : "green"} className="mt-3" aria-label="Mentor load" />
        </div>
        <StatCard label="At risk (high)" value={atRisk.length} icon={AlertTriangle} tone={atRisk.length ? "gold" : "green"} hint={`${medium.length} medium`} href="/mentor/learners?risk=high" />
        <StatCard label="Interactions this month" value={interactions} icon={NotebookPen} href="/mentor/interactions" />
        <StatCard label="Upcoming sessions" value={sessions.length} icon={Video} tone="muted" hint={sessions[0] ? fromNow(sessions[0].starts_at) : "none scheduled"} href="/mentor/sessions" />
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ActionTile title="My learners" description="Risk flags, progress" icon={Users} href="/mentor/learners" image="/brand/ssu-iconic-building-wide.webp" />
        <ActionTile title="Log interaction" description="Call, email, chat, meeting" icon={NotebookPen} href="/mentor/interactions" tone="gold" />
        <ActionTile title="Group chat" description="Talk to all your learners" icon={MessageSquare} href="/mentor/chat" tone="green" />
        <ActionTile title="Schedule session" description="Teams meeting + reminders" icon={CalendarPlus} href="/mentor/sessions" image="/brand/ssu-iconic-building-wide.webp" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Section title="Needs attention" description="Highest dropout-risk learners first." actions={<Link href="/mentor/learners" className="text-sm font-semibold text-primary">All learners <ArrowRight className="inline h-4 w-4" /></Link>}>
          {learners.length === 0 ? (
            <EmptyState icon={Users} title="No learners assigned yet" description="Admins assign learners automatically at enrolment (least-loaded mentor under the cap)." />
          ) : atRisk.length + medium.length === 0 ? (
            <EmptyState icon={AlertTriangle} title="Everyone is on track" description="No learner is flagged medium or high risk right now." />
          ) : (
            <ul className="divide-y rounded-2xl border bg-card">
              {[...atRisk, ...medium].slice(0, 6).map((l) => (
                <li key={l.id}>
                  <Link href={`/mentor/learners/${l.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/40">
                    <Avatar src={l.photo_url} name={l.full_name} size="sm" />
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{l.full_name}</div><div className="truncate text-xs text-muted-foreground">{l.risk.reasons.join(" · ") || "—"}</div></div>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", l.risk.level === "high" ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-ink")}>{l.risk.score}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Upcoming mentor sessions">
          {sessions.length === 0 ? (
            <EmptyState icon={Video} title="No sessions scheduled" action={<Link href="/mentor/sessions" className="text-sm font-semibold text-primary underline">Schedule one</Link>} />
          ) : (
            <ul className="space-y-2">
              {sessions.slice(0, 4).map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl border bg-card p-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green/10 text-green"><Video className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{s.title}</div><div className="text-xs text-muted-foreground">{fmtDateTime(s.starts_at)} · {s.learners} invited</div></div>
                  <a href={s.join_url} target="_blank" rel="noreferrer" className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white">Join</a>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
