import Link from "next/link";
import { addDays } from "date-fns";
import { Video, CalendarDays, PlayCircle, CheckCircle2, XCircle, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState, Section, LinkButton } from "@/components/ui/blocks";
import { cn, fmtDate, fmtTime, startOfIstDay, istDayKey } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { JoinButton } from "../_components/join-button";
import { recordingHref } from "@/lib/content/recording";
import { Pill } from "../_components/misc";

const UPCOMING_DAYS = 14;
const PAST_PAGE = 20;

/** Live classes grouped by week (today first), filterable by subject; past sessions with attendance and recordings. */
export default async function ClassesPage({ searchParams }: PageProps<"/student/classes">) {
  const sp = await searchParams;
  const { user, enrolment } = await getStudentContext();
  const supabase = await createClient();
  if (!enrolment) return <EmptyState icon={Video} title="No active enrolment" />;
  const now = new Date();
  const subjectFilter = typeof sp.subject === "string" ? sp.subject : null;
  const pastAll = sp.past === "all";
  const [{ data: bs }, { data: leadRow }] = await Promise.all([
    supabase.from("batch_semesters").select("id").eq("batch_id", enrolment.batch_id),
    supabase.from("platform_settings").select("value").eq("key", "join_button_lead_minutes").maybeSingle(),
  ]);
  const leadMinutes = Number(leadRow?.value ?? 15) || 15;
  const bsIds = (bs ?? []).map((b) => b.id);
  const [{ data: sessions }, { data: attendance }, { data: subjects }] = await Promise.all([
    bsIds.length ? supabase.from("sessions").select("*").in("batch_semester_id", bsIds).gte("starts_at", addDays(now, -120).toISOString()).order("starts_at") : Promise.resolve({ data: [] as never[] }),
    supabase.from("attendance").select("session_id, present, duration_minutes").eq("student_id", user.id),
    supabase.from("subjects").select("id, code, name").eq("program_id", enrolment.program_id).order("code"),
  ]);
  const subj = new Map((subjects ?? []).map((s) => [s.id, s] as const));
  const att = new Map((attendance ?? []).map((a) => [a.session_id, a] as const));
  const all = sessions ?? [];
  const usedSubjects = (subjects ?? []).filter((s) => all.some((x) => x.subject_id === s.id));
  const shown = subjectFilter ? all.filter((s) => s.subject_id === subjectFilter) : all;

  const upcomingAll = shown.filter((s) => new Date(s.ends_at) >= now && s.status !== "cancelled");
  const horizon = addDays(startOfIstDay(now), UPCOMING_DAYS);
  const upcoming = upcomingAll.filter((s) => new Date(s.starts_at) < horizon);
  const later = upcomingAll.length - upcoming.length;
  const past = shown.filter((s) => new Date(s.ends_at) < now || s.status === "completed" || s.status === "cancelled").reverse();
  // Attendance is counted over every subject, whatever the filter.
  const completed = all.filter((s) => s.status === "completed" || (new Date(s.ends_at) < now && s.status !== "cancelled" && att.has(s.id)));
  const present = completed.filter((s) => att.get(s.id)?.present).length;
  const attPct = completed.length ? Math.round((present / completed.length) * 100) : 100;
  const todayKey = istDayKey(now);
  const today = upcoming.filter((s) => istDayKey(s.starts_at) === todayKey || new Date(s.starts_at) <= now);
  const recordings = past.filter((s) => s.recording_url).length;

  // Group upcoming: Today · This week · Next week (IST days).
  const weekEnd = addDays(startOfIstDay(now), 7);
  const groups = [
    { key: "today", label: "Today", rows: today },
    { key: "week", label: "Next 7 days", rows: upcoming.filter((s) => !today.includes(s) && new Date(s.starts_at) < weekEnd) },
    { key: "next", label: "The week after", rows: upcoming.filter((s) => !today.includes(s) && new Date(s.starts_at) >= weekEnd) },
  ].filter((g) => g.rows.length);

  const href = (q: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { subject: subjectFilter, past: pastAll ? "all" : null, ...q };
    Object.entries(merged).forEach(([k, v]) => { if (v) p.set(k, v); });
    const s = p.toString();
    return `/student/classes${s ? `?${s}` : ""}`;
  };

  const Row = ({ s }: { s: (typeof all)[number] }) => (
    <div data-testid="class-row" className={cn("flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3", today.includes(s) && "border-primary/40 ring-1 ring-primary/20")}>
      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 text-primary">
        <span className="text-[10px] font-bold uppercase">{fmtDate(s.starts_at, "EEE")}</span>
        <span className="text-lg font-bold leading-none">{fmtDate(s.starts_at, "d")}</span>
      </div>
      <div className="min-w-[11rem] flex-1">
        <div className="line-clamp-2 font-semibold">{s.title ?? subj.get(s.subject_id)?.name ?? "Live class"}{s.is_guest_session ? <Pill tone="gold" className="ml-2"><Users className="h-3 w-3" /> Guest: {s.guest_name}</Pill> : null}</div>
        <div className="text-xs text-muted-foreground">{subj.get(s.subject_id)?.code} · {fmtDate(s.starts_at, "d MMM")} · {fmtTime(s.starts_at)} – {fmtTime(s.ends_at)} IST · {s.provider}</div>
      </div>
      <div className="ml-[3.75rem] sm:ml-0">
        {new Date(s.ends_at) < now || s.status === "completed" || s.status === "cancelled" ? (
          <div className="flex flex-wrap items-center gap-2">
            {s.status === "cancelled" ? <Pill tone="red">Cancelled</Pill> : att.has(s.id) ? (att.get(s.id)?.present ? <Pill tone="green"><CheckCircle2 className="h-3 w-3" /> Present{att.get(s.id)?.duration_minutes ? ` · ${att.get(s.id)?.duration_minutes}m` : ""}</Pill> : <Pill tone="red"><XCircle className="h-3 w-3" /> Absent</Pill>) : <Pill>Attendance pending</Pill>}
            {s.recording_url ? <LinkButton href={recordingHref(s.id, s.recording_url)!} size="sm" variant="outline"><PlayCircle /> Recording</LinkButton> : null}
          </div>
        ) : (
          <JoinButton startsAt={s.starts_at} endsAt={s.ends_at} joinUrl={s.join_url} audioOnly={s.audio_only} recordingUrl={recordingHref(s.id, s.recording_url)} leadMinutes={leadMinutes} status={s.status} />
        )}
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader title="Live classes" subtitle={`Join opens ${leadMinutes} minutes before start. All times are India time (IST). Audio-only works on slow connections.`} icon={Video} image="/brand/ssu-iconic-building-wide.webp" actions={<LinkButton href="/student/calendar" variant="outline" size="sm" className="border-white/40 bg-white/10 text-white hover:bg-white/20"><CalendarDays /> Calendar</LinkButton>} />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Today" value={today.length} icon={Video} tone="maroon" />
        <StatCard label="Recordings" value={recordings} icon={PlayCircle} tone="gold" />
        <StatCard label="Attendance" value={`${attPct}%`} hint={`${present}/${completed.length} classes`} icon={CheckCircle2} tone={attPct >= 75 ? "green" : "muted"} />
      </div>

      {usedSubjects.length > 1 ? (
        <nav aria-label="Filter by subject" className="mb-6 flex gap-2 overflow-x-auto pb-1" data-testid="subject-filter">
          <Link href={href({ subject: null })} aria-current={!subjectFilter ? "page" : undefined} className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", !subjectFilter ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>All</Link>
          {usedSubjects.map((s) => (
            <Link key={s.id} href={href({ subject: s.id })} aria-current={subjectFilter === s.id ? "page" : undefined} title={s.name} className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", subjectFilter === s.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{s.code}</Link>
          ))}
        </nav>
      ) : null}

      <Section title="Upcoming" description={`Next ${UPCOMING_DAYS} days`}>
        {groups.length ? (
          <div className="space-y-5">
            {groups.map((g) => (
              <div key={g.key} data-testid={`group-${g.key}`}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{g.label} · {g.rows.length}</h3>
                <div className="space-y-2">{g.rows.map((s) => <Row key={s.id} s={s} />)}</div>
              </div>
            ))}
            {later > 0 ? <p className="text-sm text-muted-foreground">{later} more class{later === 1 ? "" : "es"} later in the semester — see the <Link href="/student/calendar" className="text-primary underline">calendar</Link>.</p> : null}
          </div>
        ) : <EmptyState icon={Video} title={`No classes in the next ${UPCOMING_DAYS} days`} description={later ? "Later classes are in the calendar." : "Sessions appear once the timetable is published."} action={<LinkButton href="/student/calendar" variant="outline" size="sm">Open calendar</LinkButton>} />}
      </Section>

      <Section title="Past classes & recordings">
        {past.length ? (
          <div className="space-y-2">
            {(pastAll ? past : past.slice(0, PAST_PAGE)).map((s) => <Row key={s.id} s={s} />)}
            {!pastAll && past.length > PAST_PAGE ? <LinkButton href={href({ past: "all" })} variant="ghost" size="sm" className="w-full">Show all {past.length}</LinkButton> : null}
          </div>
        ) : <EmptyState icon={PlayCircle} title="No past classes yet" />}
      </Section>
    </div>
  );
}
