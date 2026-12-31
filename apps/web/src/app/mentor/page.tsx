import Link from "next/link";
import type { Metadata } from "next";
import { Users, AlertTriangle, NotebookPen, Video, MessageSquare, CalendarPlus, ArrowRight } from "lucide-react";
import { PageHeader, StatCard, ActionTile, EmptyState, Section } from "@/components/ui/blocks";
import { Progress, Avatar } from "@/components/ui/primitives";
import { requireRole } from "@/lib/auth";
import { getLearners, mentorCap, interactionsThisMonth, mentorSessions } from "@/lib/mentor";
import { cn, fmtDateTime, fromNow, firstName } from "@/lib/utils";
import { createAdminClient } from "@/lib/supabase/server";
import { StackBar } from "@/components/viz";
import { HeartHandshake, UserX } from "lucide-react";

export const metadata: Metadata = { title: "Mentor dashboard" };

export default async function MentorDashboard() {
  const user = await requireRole("mentor");
  const [learners, cap, interactions, sessions] = await Promise.all([getLearners(user.id), mentorCap(), interactionsThisMonth(user.id), mentorSessions(user.id, true)]);
  const atRisk = learners.filter((l) => l.risk.level === "high");
  const medium = learners.filter((l) => l.risk.level === "medium");
  const loadPct = Math.min(100, Math.round((100 * learners.length) / cap));
  const away = learners.filter((l) => !l.last_login_at || Date.now() - Date.parse(l.last_login_at) > 7 * 86_400_000);
  const { data: adv } = await createAdminClient().from("mentor_advice").select("id, advice, created_at, student_id, faculty:profiles!mentor_advice_faculty_id_fkey(full_name), student:profiles!mentor_advice_student_id_fkey(full_name), subjects(code)").eq("mentor_id", user.id).eq("status", "open").order("created_at", { ascending: false }).limit(8);
  const advice = (adv ?? []) as unknown as { id: string; advice: string; created_at: string; student_id: string; faculty: { full_name: string } | null; student: { full_name: string } | null; subjects: { code: string } | null }[];
  return (
    <>
      <PageHeader title={`Namaste, ${firstName(user.full_name, "Mentor")}`} subtitle="Your learners, their risk flags and your next sessions." icon={Users} image="/brand/ssu-iconic-building-wide.webp" />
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

      {learners.length ? (
        <div className="ssu-card mt-4 grid items-center gap-4 p-4 md:grid-cols-[1fr_auto]">
          <StackBar label="Mentees by risk" parts={[{ label: "On track", value: learners.length - atRisk.length - medium.length, tone: 4 }, { label: "Watch", value: medium.length, tone: 3 }, { label: "High risk", value: atRisk.length, tone: 1 }]} />
          <Link href="/mentor/learners?inactive=1" className="flex items-center gap-2 text-sm"><UserX className="h-4 w-4 text-primary" aria-hidden /><b>{away.length}</b> away 7+ days</Link>
        </div>
      ) : null}

      {advice.length ? (
        <Section title="Advice from teachers" description="Teachers flagged these learners for you." className="mt-6">
          <ul className="grid gap-2 md:grid-cols-2" data-testid="mentor-advice">
            {advice.map((a) => (
              <li key={a.id}><Link href={`/mentor/learners/${a.student_id}`} className="ssu-card flex gap-3 p-3 hover:shadow-md">
                <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{a.student?.full_name} <span className="font-normal text-muted-foreground">· from {a.faculty?.full_name}{a.subjects ? ` (${a.subjects.code})` : ""}</span></span><span className="line-clamp-2 text-sm text-muted-foreground">{a.advice}</span><span className="text-[11px] text-muted-foreground">{fromNow(a.created_at)}</span></span>
              </Link></li>
            ))}
          </ul>
        </Section>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ActionTile title="My learners" description="Risk flags, progress" icon={Users} href="/mentor/learners" image="/brand/ssu-iconic-building-wide.webp" />
        <ActionTile title="Log interaction" description="Call, email, chat, meeting" icon={NotebookPen} href="/mentor/interactions" tone="gold" />
        <ActionTile title="Group chat" description="Talk to all your learners" icon={MessageSquare} href="/mentor/chat" tone="green" />
        <ActionTile title="Schedule session" description="Teams meeting + reminders" icon={CalendarPlus} href="/mentor/sessions" image="/brand/ssu-iconic-building-wide.webp" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Section title="Needs attention" description="Highest dropout-risk learners first." actions={<Link href="/mentor/learners" className="text-sm font-semibold text-primary">All learners <ArrowRight className="inline h-4 w-4" /></Link>}>
          {learners.length === 0 ? (
            <EmptyState icon={Users} title="No learners assigned yet" description="Learners are allocated at random among mentors when they enrol." />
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
