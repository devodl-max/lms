import Link from "next/link";
import { addDays } from "date-fns";
import { LayoutDashboard, Video, ClipboardList, FileText, Megaphone, CalendarDays, Wallet, Flame, MessageSquare, Award, GraduationCap, Mail, BookOpen, Map as MapIcon, ListChecks, ArrowRight, Sparkles, Sun, Target, HelpCircle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState, Section, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Avatar, Progress } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtDateTime, fmtTime, inr, cn, startOfIstDay, istDayKey, firstName } from "@/lib/utils";
import { semesterWeek, nextClass, isSameDay, sortDue, overdueCount, type DueItem } from "@/lib/dashboard";
import { getStudentContext, asRecord, asArray } from "./_lib/data";
import { ProgressRing } from "./_components/progress-ring";
import { JoinButton } from "./_components/join-button";
import { Countdown } from "./_components/countdown";
import { recordingHref } from "@/lib/content/recording";
import { ReadOnlyBanner, Pill } from "./_components/misc";
import { learnerInsights } from "@/lib/insights/learner";
import { XpBar } from "@/components/viz";
import { DIGITAL_LIBRARY_URL } from "@/components/layout/nav-config";
import { Compass, LibraryBig, Lightbulb } from "lucide-react";

type Dash = {
  mentor?: { id: string; name: string; email: string | null; mobile: string | null; photo: string | null } | null;
  fee_due?: number;
  unread_notifications?: number;
  unread_forum?: number;
  badges?: { key: string; label: string; awarded_at: string }[];
  streak_days?: number;
};

/** How many upcoming (not today) classes the dashboard lists; the rest are one tap away in Live classes. */
const UPCOMING_LIMIT = 3;

export default async function StudentDashboard() {
  const { user, enrolment, semester, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const now = new Date();
  const todayStart = startOfIstDay(now).toISOString();

  const [{ data: dashJson }, { data: leadRow }] = await Promise.all([
    supabase.rpc("student_dashboard"),
    supabase.from("platform_settings").select("value").eq("key", "join_button_lead_minutes").maybeSingle(),
  ]);
  const dash = asRecord<Dash>(dashJson, {});
  const leadMinutes = Number(leadRow?.value ?? 15) || 15;

  if (!enrolment) {
    return (
      <div>
        <PageHeader title={`Welcome, ${user.full_name || "student"}`} subtitle="Your enrolment is not active yet." icon={LayoutDashboard} image="/brand/ssu-iconic-building-wide.webp" />
        <EmptyState icon={GraduationCap} title="No active enrolment" description="Your programme appears here once the admissions office confirms your enrolment. For help, raise a ticket or email the helpdesk." action={<LinkButton href="/helpcenter?tab=new" variant="outline">Contact support</LinkButton>} />
      </div>
    );
  }

  const program = enrolment.program, batch = enrolment.batch;
  const ins = await learnerInsights(user.id, false);
  const topFlag = ins?.flags[0] ?? null;
  const { data: subjects } = semester
    ? await supabase.from("subjects").select("id, code, name, credits, image_url").eq("program_id", enrolment.program_id).eq("semester_id", semester.semester_id).order("code")
    : { data: [] as { id: string; code: string; name: string; credits: number; image_url: string | null }[] };
  const subjectIds = (subjects ?? []).map((s) => s.id);

  const [{ data: batchSems }, { data: modules }, { data: announcements }, { data: calendar }, { data: groups }, { data: quizzes }, { data: myAttempts }] = await Promise.all([
    supabase.from("batch_semesters").select("id").eq("batch_id", enrolment.batch_id),
    subjectIds.length ? supabase.from("modules").select("id, subject_id").in("subject_id", subjectIds) : Promise.resolve({ data: [] as { id: string; subject_id: string }[] }),
    supabase.from("announcements").select("id, title, body, scope, sent_at").order("sent_at", { ascending: false }).limit(5),
    supabase.from("academic_calendar").select("id, title, date, end_date, event_type").gte("date", istDayKey(now)).or(`batch_id.eq.${enrolment.batch_id},program_id.eq.${enrolment.program_id},and(batch_id.is.null,program_id.is.null)`).order("date").limit(10),
    supabase.from("group_members").select("group_id").eq("user_id", user.id),
    subjectIds.length ? supabase.from("quizzes").select("id, title, subject_id").in("subject_id", subjectIds).eq("published", true).eq("is_embedded_in_video", false).order("title").limit(30) : Promise.resolve({ data: [] as { id: string; title: string; subject_id: string | null }[] }),
    supabase.from("quiz_attempts").select("quiz_id").eq("student_id", user.id).not("submitted_at", "is", null),
  ]);
  const bsIds = (batchSems ?? []).map((b) => b.id);
  const moduleIds = (modules ?? []).map((m) => m.id);

  const [{ data: sessions }, { data: chapters }, { data: assignments }, { data: mySubs }, { data: examSchedules }] = await Promise.all([
    bsIds.length ? supabase.from("sessions").select("id, title, starts_at, ends_at, join_url, recording_url, audio_only, status, subject_id, provider").in("batch_semester_id", bsIds).gte("ends_at", todayStart).lte("starts_at", addDays(now, 7).toISOString()).neq("status", "cancelled").order("starts_at").limit(12) : Promise.resolve({ data: [] as never[] }),
    moduleIds.length ? supabase.from("chapters").select("id, module_id").in("module_id", moduleIds) : Promise.resolve({ data: [] as { id: string; module_id: string }[] }),
    subjectIds.length ? supabase.from("assignments").select("id, title, due_at, subject_id").in("subject_id", subjectIds).order("due_at", { ascending: true, nullsFirst: false }).limit(30) : Promise.resolve({ data: [] as never[] }),
    supabase.from("submissions").select("assignment_id").eq("student_id", user.id),
    bsIds.length ? supabase.from("exam_schedules").select("id, name").in("batch_semester_id", bsIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const chapterIds = (chapters ?? []).map((c) => c.id);
  const submittedIds = new Set((mySubs ?? []).map((s) => s.assignment_id));
  const scheduleIds = (examSchedules ?? []).map((e) => e.id);

  const groupRooms = (groups ?? []).map((g) => `group:${g.group_id}`);
  if (dash.mentor?.id) groupRooms.push(`dm:${[user.id, dash.mentor.id].sort().join(":")}`);
  const [{ data: items }, { data: progress }, { data: exams }, chatRes] = await Promise.all([
    chapterIds.length ? supabase.from("content_items").select("id, chapter_id").in("chapter_id", chapterIds).not("published_at", "is", null) : Promise.resolve({ data: [] as { id: string; chapter_id: string }[] }),
    supabase.from("content_progress").select("content_item_id, completed").eq("student_id", user.id),
    scheduleIds.length ? supabase.from("exams").select("id, starts_at, subject_id, exam_schedule_id").in("exam_schedule_id", scheduleIds).gte("starts_at", now.toISOString()).order("starts_at").limit(3) : Promise.resolve({ data: [] as never[] }),
    groupRooms.length
      ? supabase.from("chat_messages").select("id", { count: "exact", head: true }).in("room", groupRooms).neq("sender_id", user.id).gte("created_at", addDays(now, -7).toISOString())
      : Promise.resolve({ count: 0 as number | null }),
  ]);
  const unreadChat = chatRes.count ?? 0;

  // Progress per subject + overall
  const chapterToSubject = new Map<string, string>();
  const moduleToSubject = new Map((modules ?? []).map((m) => [m.id, m.subject_id] as const));
  for (const c of chapters ?? []) chapterToSubject.set(c.id, moduleToSubject.get(c.module_id) ?? "");
  const doneSet = new Set((progress ?? []).filter((p) => p.completed).map((p) => p.content_item_id));
  const perSubject = new Map<string, { total: number; done: number }>();
  for (const it of items ?? []) {
    const sid = chapterToSubject.get(it.chapter_id) ?? "";
    const cur = perSubject.get(sid) ?? { total: 0, done: 0 };
    cur.total += 1;
    if (doneSet.has(it.id)) cur.done += 1;
    perSubject.set(sid, cur);
  }
  const totals = [...perSubject.values()].reduce((a, p) => ({ total: a.total + p.total, done: a.done + p.done }), { total: 0, done: 0 });
  const studyPct = totals.total ? Math.round((totals.done / totals.total) * 100) : 0;
  const subjName = new Map((subjects ?? []).map((s) => [s.id, s] as const));

  // Due next: unsubmitted assignments + quizzes never submitted, overdue first.
  const attempted = new Set((myAttempts ?? []).map((a) => a.quiz_id));
  const due = sortDue(
    [
      ...(assignments ?? []).filter((a) => !submittedIds.has(a.id)).map<DueItem>((a) => ({ id: a.id, kind: "assignment", title: a.title, href: `/student/assignments/${a.id}`, due_at: a.due_at, subject: subjName.get(a.subject_id)?.code })),
      ...(quizzes ?? []).filter((q) => !attempted.has(q.id)).map<DueItem>((q) => ({ id: q.id, kind: "quiz", title: q.title, href: `/student/quizzes/${q.id}`, due_at: null, subject: q.subject_id ? subjName.get(q.subject_id)?.code : undefined })),
    ],
    now,
  );
  const overdue = overdueCount(due, now);
  const dueShown = due.slice(0, 5);

  const creditsReq = program?.total_credits || 0;
  const creditsPct = creditsReq ? (enrolment.credits_earned / creditsReq) * 100 : 0;
  const feeDue = Number(dash.fee_due ?? 0);
  // Finished classes without a recording are noise on the dashboard; they stay listed under Live classes.
  const allSessions = (sessions ?? []).filter((s) => new Date(s.ends_at) > now || s.recording_url);
  const todaySessions = allSessions.filter((s) => isSameDay(s.starts_at, now) || (new Date(s.starts_at) < now && new Date(s.ends_at) > now));
  const upcoming = allSessions.filter((s) => !todaySessions.includes(s));
  const shownSessions = [...todaySessions, ...upcoming.slice(0, UPCOMING_LIMIT)];
  const moreSessions = upcoming.length - Math.min(upcoming.length, UPCOMING_LIMIT);
  const focus = nextClass(allSessions, now);
  const week = semesterWeek(semester?.start_date, semester?.end_date, now);
  const nextExamEvent = (calendar ?? []).find((c) => c.event_type === "exam") ?? (calendar ?? []).find((c) => /examination|exams?\b/i.test(c.title) && !/registration/i.test(c.title));
  const badges = asArray<{ key: string; label: string; awarded_at: string }>(dash.badges);
  const greetName = firstName(user.full_name, "Student");
  const sessionTitle = (s: { title: string | null; subject_id: string }) => s.title ?? subjName.get(s.subject_id)?.name ?? "Live class";

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${greetName}`}
        subtitle={`${program?.name ?? ""} · ${batch?.intake_label ?? ""}`}
        icon={LayoutDashboard}
        image="/brand/ssu-iconic-building-wide.webp"
        actions={<div className="flex flex-wrap items-center gap-2"><StatusBadge status={enrolment.status} className="bg-white/15 text-white border-white/30" /><span className="rounded-full bg-white/15 px-3 py-1 font-mono text-xs text-white">{enrolment.enrolment_id}</span></div>}
      />
      {readOnly ? <ReadOnlyBanner status={enrolment.status} /> : null}

      {ins ? (
        <Link href="/student/progress" data-testid="progress-strip" className="ssu-card mb-6 grid items-center gap-4 p-4 transition hover:shadow-md md:grid-cols-[1.3fr_auto_1.2fr]">
          <XpBar level={ins.level.level} title={ins.level.title} xp={ins.level.xp} next={ins.level.next} from={ins.level.from} />
          <span className="flex items-center gap-4 text-sm">
            <span className="flex flex-col items-center"><Flame className="h-6 w-6" style={{ color: "var(--viz-1)" }} aria-hidden /><b className="text-lg leading-none">{ins.streak.current}</b><span className="text-[11px] text-muted-foreground">day streak</span></span>
            <span className="flex flex-col items-center"><Award className="h-6 w-6" style={{ color: "var(--viz-3)" }} aria-hidden /><b className="text-lg leading-none">{ins.badges.filter((b) => b.earned).length}</b><span className="text-[11px] text-muted-foreground">badges</span></span>
          </span>
          <span className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden /><span><b>{topFlag ? topFlag.title : ins.cheer}</b>{topFlag?.talkTo ? <span className="block text-xs text-muted-foreground">Talk to {topFlag.talkTo.name}</span> : <span className="block text-xs text-muted-foreground">See my progress →</span>}</span></span>
        </Link>
      ) : null}

      {/* Today — semester position, the next class, the most urgent item. */}
      <section aria-labelledby="today-h" data-testid="today-panel" className="ssu-card mb-6 grid gap-0 divide-y overflow-hidden md:grid-cols-3 md:divide-x md:divide-y-0">
        <h2 id="today-h" className="sr-only">Today</h2>
        <div className="p-4" data-testid="semester-progress">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><CalendarDays className="h-4 w-4 text-primary" /> Semester {enrolment.current_semester}</div>
          {week ? (
            <>
              <div className="mt-1 text-xl font-bold">{week.phase === "before" ? `Starts ${fmtDate(semester?.start_date)}` : week.phase === "ended" ? "Semester ended" : `Week ${week.week} of ${week.weeks}`}</div>
              <Progress value={week.pct} className="mt-2 h-2" tone="maroon" aria-label={`Semester ${week.pct}% complete`} />
              <div className="mt-1.5 text-xs text-muted-foreground">{week.phase === "running" ? `${week.daysLeft} days left · ends ${fmtDate(semester?.end_date)}` : `${fmtDate(semester?.start_date)} – ${fmtDate(semester?.end_date)}`} · {studyPct}% of study material done</div>
            </>
          ) : <div className="mt-1 text-sm text-muted-foreground">Semester dates will appear once the timetable is published.</div>}
        </div>
        <div className="p-4" data-testid="today-next-class">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Sun className="h-4 w-4 text-gold" /> {todaySessions.length ? `Today · ${todaySessions.length} class${todaySessions.length > 1 ? "es" : ""}` : focus ? "No classes today · next class" : "Today"}</div>
          {focus ? (
            <div className="mt-1">
              <div className="line-clamp-2 font-semibold">{sessionTitle(focus)}</div>
              <div className="text-xs text-muted-foreground">{isSameDay(focus.starts_at, now) ? "Today" : fmtDate(focus.starts_at, "EEE d MMM")} · {fmtTime(focus.starts_at)} – {fmtTime(focus.ends_at)}</div>
              <div className="mt-2"><JoinButton startsAt={focus.starts_at} endsAt={focus.ends_at} joinUrl={focus.join_url} audioOnly={focus.audio_only} recordingUrl={recordingHref(focus.id, focus.recording_url)} leadMinutes={leadMinutes} status={focus.status} /></div>
            </div>
          ) : <div className="mt-1 text-sm text-muted-foreground">No classes in the next 7 days. Use the time for self-study.</div>}
        </div>
        <div className="p-4" data-testid="today-due">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Target className="h-4 w-4 text-destructive" /> Due next{overdue ? <Pill tone="red" className="ml-auto" >{overdue} overdue</Pill> : null}</div>
          {due[0] ? (
            <Link href={due[0].href} className="mt-1 block rounded-lg hover:bg-muted/50">
              <div className="line-clamp-2 font-semibold">{due[0].title}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{due[0].subject} · {due[0].kind === "quiz" ? "Quiz" : "Assignment"} {due[0].due_at ? <Countdown to={due[0].due_at} /> : <Pill>Not attempted</Pill>}</div>
            </Link>
          ) : <div className="mt-1 flex items-center gap-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> You are all caught up.</div>}
        </div>
      </section>

      {/* KPI row: two per row on phones, four on wide screens. */}
      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Link href="/student/results" className="ssu-card flex items-center gap-4 p-4 transition-shadow hover:shadow-md">
          <ProgressRing value={creditsPct} size={64} stroke={7} tone="green" label={<span className="text-sm">{enrolment.credits_earned}</span>} sub={`/ ${creditsReq || "—"}`} className="hidden sm:flex" />
          <div className="min-w-0">
            <div className="text-2xl font-bold leading-none tracking-tight sm:hidden">{enrolment.credits_earned}<span className="text-sm font-medium text-muted-foreground">/{creditsReq || "—"}</span></div>
            <div className="mt-1 truncate text-xs font-medium uppercase tracking-wide text-muted-foreground sm:mt-0">Credits earned</div>
            <div className="text-xs text-muted-foreground">{enrolment.cgpa ? <>CGPA <b className="text-foreground">{enrolment.cgpa}</b></> : "CGPA after first results"}</div>
          </div>
        </Link>
        <StatCard label="Fees" value={feeDue > 0 ? inr(feeDue) : "No dues"} hint={feeDue > 0 ? "Due — tap to pay" : "All invoices paid"} icon={Wallet} tone={feeDue > 0 ? "gold" : "green"} href="/student/fees" />
        <StatCard label="Study streak" value={`${ins?.streak.current ?? dash.streak_days ?? 0} days`} hint={`Best ${ins?.streak.best ?? 0} days`} icon={Flame} tone="maroon" href="/student/progress" />
        <StatCard label="Forum & chat" value={`${(dash.unread_forum ?? 0) + unreadChat} new`} hint={`${dash.unread_notifications ?? 0} notifications`} icon={MessageSquare} tone="muted" href="/student/forums" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Live classes */}
          <Section title="Live classes" description={`Join opens ${leadMinutes} minutes before start.`} actions={<LinkButton href="/student/classes" variant="ghost" size="sm">All classes <ArrowRight /></LinkButton>}>
            {shownSessions.length ? (
              <div className="space-y-2" data-testid="class-list">
                {shownSessions.map((s) => (
                  <div key={s.id} data-testid="class-row" className={cn("flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3", focus?.id === s.id ? "border-primary/40 ring-1 ring-primary/20" : "")}>
                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <span className="text-[10px] font-bold uppercase">{isSameDay(s.starts_at, now) ? "Today" : fmtDate(s.starts_at, "EEE")}</span>
                      <span className="text-lg font-bold leading-none">{fmtDate(s.starts_at, "d")}</span>
                    </div>
                    <div className="min-w-[11rem] flex-1">
                      <div className="line-clamp-2 font-semibold">{sessionTitle(s)}</div>
                      <div className="text-xs text-muted-foreground">{subjName.get(s.subject_id)?.code ?? ""} · {fmtTime(s.starts_at)} – {fmtTime(s.ends_at)} · {s.provider}</div>
                    </div>
                    <div className="ml-[3.75rem] sm:ml-0"><JoinButton startsAt={s.starts_at} endsAt={s.ends_at} joinUrl={s.join_url} audioOnly={s.audio_only} recordingUrl={recordingHref(s.id, s.recording_url)} leadMinutes={leadMinutes} status={s.status} /></div>
                  </div>
                ))}
                {moreSessions > 0 ? <Link href="/student/classes" className="block rounded-xl px-3 py-2 text-center text-sm font-medium text-primary hover:bg-muted">+{moreSessions} more this week</Link> : null}
              </div>
            ) : (
              <EmptyState icon={Video} title="No classes in the next 7 days" description="Check the timetable in your calendar." action={<LinkButton href="/student/calendar" variant="outline" size="sm">Open calendar</LinkButton>} />
            )}
          </Section>

          {/* Due next */}
          <Section title="Due next" description="Overdue work first, then what is due soonest.">
            <div className="grid gap-3 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="h-4 w-4 text-gold" /> Assignments &amp; quizzes{overdue ? <Pill tone="red" className="ml-auto font-sans">{overdue} overdue</Pill> : null}</CardTitle></CardHeader>
                <CardContent className="space-y-2" data-testid="due-list">
                  {dueShown.length ? dueShown.map((a) => (
                    <Link key={`${a.kind}-${a.id}`} href={a.href} className="flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2 hover:bg-muted">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{a.kind === "quiz" ? <HelpCircle className="mr-1 inline h-3.5 w-3.5 text-primary" aria-label="Quiz" /> : null}{a.title}</div>
                        <div className="text-[11px] text-muted-foreground">{a.subject}{a.kind === "quiz" ? " · quiz" : ""}</div>
                      </div>
                      {a.due_at ? <Countdown to={a.due_at} className="shrink-0" /> : <Pill className="shrink-0">Not attempted</Pill>}
                    </Link>
                  )) : <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-green" /> Nothing pending.</p>}
                  {due.length > dueShown.length ? <LinkButton href="/student/assignments" variant="ghost" size="sm" className="w-full">See all {due.length}</LinkButton> : null}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><FileText className="h-4 w-4 text-destructive" /> Exams</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {exams?.length ? exams.map((e) => (
                    <Link key={e.id} href="/student/exams" className="flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2 hover:bg-muted">
                      <div className="min-w-0"><div className="truncate text-sm font-medium">{subjName.get(e.subject_id)?.name ?? "Exam"}</div><div className="text-[11px] text-muted-foreground">{fmtDateTime(e.starts_at)}</div></div>
                      <Countdown to={e.starts_at} label="Starts" className="shrink-0" />
                    </Link>
                  )) : nextExamEvent ? (
                    <div className="rounded-xl bg-muted/50 px-3 py-2" data-testid="exam-calendar-fallback">
                      <div className="text-sm font-medium">{nextExamEvent.title}</div>
                      <div className="text-[11px] text-muted-foreground">{fmtDate(nextExamEvent.date)} · date sheet not yet published</div>
                    </div>
                  ) : <p className="text-sm text-muted-foreground">No exams scheduled yet.</p>}
                  <LinkButton href="/student/exams" variant="outline" size="sm" className="w-full">Exam registration</LinkButton>
                </CardContent>
              </Card>
            </div>
          </Section>

          {/* Progress per subject */}
          <Section title="Progress by subject" description={totals.total ? `${totals.done} of ${totals.total} learning items completed this semester.` : undefined} actions={<LinkButton href="/student/subjects" variant="ghost" size="sm">All subjects <ArrowRight /></LinkButton>}>
            {subjects?.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {subjects.map((s) => {
                  const p = perSubject.get(s.id) ?? { total: 0, done: 0 };
                  const pctv = p.total ? Math.round((p.done / p.total) * 100) : 0;
                  return (
                    <Link key={s.id} href={`/student/subjects/${s.id}`} className="ssu-card flex items-center gap-3 p-3 transition-shadow hover:shadow-md">
                      <ProgressRing value={pctv} size={56} stroke={7} tone={pctv >= 100 ? "green" : pctv > 0 ? "maroon" : "gold"} label={<span className="text-xs">{pctv}%</span>} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{s.name}</div>
                        <div className="text-[11px] text-muted-foreground">{s.code} · {s.credits} credits · {p.done}/{p.total} items</div>
                        <Progress value={pctv} className="mt-1.5 h-1.5" tone={pctv >= 100 ? "green" : "maroon"} aria-label={`${s.name}: ${pctv}% complete`} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon={BookOpen} title="No subjects yet" description="Subjects appear when your semester starts." />
            )}
          </Section>
        </div>

        <div className="space-y-6">
          {/* Mentor */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><GraduationCap className="h-4 w-4 text-primary" /> My mentor</CardTitle></CardHeader>
            <CardContent>
              {dash.mentor ? (
                <div className="flex items-center gap-3">
                  <Avatar src={dash.mentor.photo} name={dash.mentor.name} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{dash.mentor.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{dash.mentor.email}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {dash.mentor.email ? <Button asChild size="sm" variant="outline"><a href={`mailto:${dash.mentor.email}`} aria-label="Email mentor"><Mail /></a></Button> : null}
                      <LinkButton href="/student/mentor" size="sm"><MessageSquare /> Message</LinkButton>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">A mentor will be assigned shortly.</p>
              )}
            </CardContent>
          </Card>

          {/* Announcements */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Megaphone className="h-4 w-4 text-gold" /> Announcements</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {announcements?.length ? announcements.slice(0, 3).map((a) => (
                <details key={a.id} className="rounded-xl bg-muted/50 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium">{a.title} <span className="ml-1 text-[11px] font-normal text-muted-foreground">{fmtDate(a.sent_at)}</span></summary>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{a.body}</p>
                </details>
              )) : <p className="text-sm text-muted-foreground">No announcements.</p>}
              {(announcements?.length ?? 0) > 3 ? <LinkButton href="/student/announcements" variant="ghost" size="sm" className="w-full">All announcements</LinkButton> : null}
            </CardContent>
          </Card>

          {/* Calendar strip */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-4 w-4 text-green" /> Academic calendar</CardTitle></CardHeader>
            <CardContent>
              {calendar?.length ? (
                <div className="flex gap-2 overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="Upcoming calendar events">
                  {calendar.map((c) => (
                    <div key={c.id} className={cn("w-24 shrink-0 rounded-xl border p-2 text-center", c.event_type === "holiday" ? "bg-green/5 border-green/30" : c.event_type === "exam" ? "bg-destructive/5 border-destructive/30" : "bg-sand/60")}>
                      <div className="text-[10px] font-bold uppercase text-muted-foreground">{fmtDate(c.date, "MMM")}</div>
                      <div className="text-xl font-bold leading-none">{fmtDate(c.date, "d")}</div>
                      <div className="mt-1 line-clamp-2 text-[11px] font-medium">{c.title}</div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-muted-foreground">No upcoming events.</p>}
              <LinkButton href="/student/calendar" variant="ghost" size="sm" className="mt-2 w-full">Full calendar</LinkButton>
            </CardContent>
          </Card>

          {/* Badges */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Award className="h-4 w-4 text-gold" /> Badges</CardTitle></CardHeader>
            <CardContent>
              {badges.length ? (
                <div className="flex flex-wrap gap-2">
                  {badges.map((b) => <Badge key={b.key} variant="gold" title={fmtDate(b.awarded_at)}><Sparkles className="h-3 w-3" /> {b.label}</Badge>)}
                </div>
              ) : <p className="text-sm text-muted-foreground">Complete your first quiz to earn a badge.</p>}
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-2">
            <Link href="/student/guide" className="ssu-card flex flex-col items-center gap-1 p-3 text-center text-sm font-semibold hover:shadow-md" data-testid="guide-card"><Compass className="h-6 w-6 text-primary" aria-hidden /> LMS Guide<span className="text-[11px] font-normal text-muted-foreground">Quests and tips</span></Link>
            <a href={DIGITAL_LIBRARY_URL} target="_blank" rel="noreferrer" className="ssu-card flex flex-col items-center gap-1 p-3 text-center text-sm font-semibold hover:shadow-md" data-testid="library-card"><LibraryBig className="h-6 w-6 text-primary" aria-hidden /> Digital Library<span className="text-[11px] font-normal text-muted-foreground">Opens in a new tab</span></a>
            <LinkButton href="/student/guide#flow" variant="outline"><MapIcon /> Study flow</LinkButton>
            <LinkButton href="/student/feedback" variant="outline"><ListChecks /> Feedback</LinkButton>
          </div>
        </div>
      </div>
    </div>
  );
}
