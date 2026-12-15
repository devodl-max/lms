import type { Metadata } from "next";
import { istDayKey } from "@/lib/utils";
import { Video, CalendarPlus, CheckCircle2, Users, Clock, ExternalLink } from "lucide-react";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { requireRole } from "@/lib/auth";
import { getLearners, mentorSessions } from "@/lib/mentor";
import { cn, fmtDate, fmtTime, fromNow } from "@/lib/utils";
import { scheduleSession } from "./actions";

export const metadata: Metadata = { title: "Mentor sessions" };
export const dynamic = "force-dynamic";

/** Tomorrow 6 PM IST, as a datetime-local value. */
function defaultStart() {
  return `${istDayKey(new Date(Date.now() + 24 * 3600_000))}T18:00`;
}

export default async function SessionsPage({ searchParams }: PageProps<"/mentor/sessions">) {
  const user = await requireRole("mentor");
  const sp = await searchParams;
  const [learners, sessions] = await Promise.all([getLearners(user.id), mentorSessions(user.id)]);
  const now = Date.now();
  const upcoming = sessions.filter((s) => new Date(s.ends_at).getTime() >= now);
  const past = sessions.filter((s) => new Date(s.ends_at).getTime() < now).reverse();
  return (
    <>
      <PageHeader title="Mentor sessions" subtitle="Group sessions on Microsoft Teams. Learners get the link on their dashboard, by email/SMS and in the group chat." icon={Video} image="/brand/ssu-iconic-building-wide.webp" />
      {sp.scheduled ? <div className="mb-4 flex items-center gap-2 rounded-xl bg-green/10 p-3 text-sm font-semibold text-green"><CheckCircle2 className="h-4 w-4" /> Session scheduled and learners notified.</div> : null}
      {typeof sp.error === "string" ? <div className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{sp.error}</div> : null}
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <form action={scheduleSession} className="space-y-3 rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><CalendarPlus className="h-5 w-5 text-primary" /> Schedule a session</h2>
          <Field label="Title" required><Input name="title" placeholder="e.g. Semester 1 check-in" required /></Field>
          <Field label="Starts" required><Input type="datetime-local" name="startsAt" defaultValue={defaultStart()} required /></Field>
          <Field label="Duration" required><Select name="duration" defaultValue="45">{[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select></Field>
          <Field label="Agenda" hint="Optional, shared with learners"><Textarea name="agenda" rows={3} /></Field>
          <div className="flex items-center gap-2 rounded-xl bg-sand/60 p-3 text-xs"><Users className="h-4 w-4 text-primary" /> {learners.length} learners will be invited</div>
          <Button type="submit" className="w-full" disabled={learners.length === 0}><Video /> Create Teams meeting</Button>
        </form>
        <div className="space-y-6">
          <Section title="Upcoming">
            {upcoming.length === 0 ? (
              <EmptyState icon={Video} title="No upcoming sessions" description="Schedule one with the form." />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {upcoming.map((s) => <SessionCard key={s.id} s={s} />)}
              </ul>
            )}
          </Section>
          {past.length ? (
            <Section title="Past sessions">
              <ul className="grid gap-3 sm:grid-cols-2">{past.slice(0, 6).map((s) => <SessionCard key={s.id} s={s} past />)}</ul>
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}

function SessionCard({ s, past }: { s: { id: string; title: string; starts_at: string; ends_at: string; join_url: string; learners: number }; past?: boolean }) {
  return (
    <li className={cn("flex gap-3 rounded-2xl border bg-card p-4", past && "opacity-70")}>
      <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl ssu-gradient text-white"><span className="text-[10px] uppercase">{fmtDate(s.starts_at, "MMM")}</span><span className="text-xl font-bold leading-none">{fmtDate(s.starts_at, "d")}</span></div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{s.title}</div>
        <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground"><span><Clock className="mr-1 inline h-3 w-3" />{fmtTime(s.starts_at)} – {fmtTime(s.ends_at)}</span><span><Users className="mr-1 inline h-3 w-3" />{s.learners}</span><span>{fromNow(s.starts_at)}</span></div>
        {!past ? <a href={s.join_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white"><ExternalLink className="h-3 w-3" /> Join on Teams</a> : null}
      </div>
    </li>
  );
}
