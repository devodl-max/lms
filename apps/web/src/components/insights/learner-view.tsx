import Link from "next/link";
import {
  Flame, Trophy, BookOpen, ListChecks, Video, MessagesSquare, Users, HelpCircle, LifeBuoy, GraduationCap, Mail, Phone, Lock,
  Sparkles, Heart, AlertTriangle, Lightbulb, Sun, Clock, CalendarDays, Award, Target, Rocket, Medal, Star, Zap, Shield, Compass,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Ring, Tile, BarList, Columns, StudyHeatmap, XpBar } from "@/components/viz";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { cn, fromNow } from "@/lib/utils";
import type { LearnerInsights } from "@/lib/insights/learner";
import type { Flag } from "@/lib/insights/rules";

const BADGE_ICON: Record<string, LucideIcon> = { first_steps: Compass, quiz_taker: ListChecks, sharp_shooter: Target, on_fire: Flame, half_way: Rocket, regular: Video, voice: MessagesSquare, team_player: Users, curious: Lightbulb };
const FLAG_STYLE: Record<Flag["tone"], { icon: LucideIcon; cls: string }> = {
  alert: { icon: AlertTriangle, cls: "border-[color:var(--viz-1)]/40 bg-[color:var(--viz-1)]/8" },
  nudge: { icon: Lightbulb, cls: "border-[color:var(--viz-3)]/50 bg-[color:var(--viz-3)]/10" },
  warm: { icon: Heart, cls: "border-[color:var(--viz-4)]/40 bg-[color:var(--viz-4)]/8" },
};

function Card({ title, icon: Icon, children, className, action }: { title: string; icon: LucideIcon; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={cn("ssu-card p-4", className)} aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><Icon className="h-4.5 w-4.5 text-primary" aria-hidden /> <span className="flex-1">{title}</span>{action}</h2>
      {children}
    </section>
  );
}

/** Where "talk to" points: learners get a link to act; staff see who is responsible. */
function talkHref(f: Flag, audience: "student" | "staff", subjects: NonNullable<LearnerInsights>["subjects"]): string | null {
  if (!f.talkTo || audience !== "student") return null;
  if (f.talkTo.role === "mentor") return "/student/mentor";
  if (f.talkTo.role === "helpdesk") return "/helpcenter";
  const s = subjects.find((x) => x.code === f.talkTo?.subject);
  return s ? `/student/subjects/${s.id}` : "/student/subjects";
}

/**
 * The learner dashboard: progress, classes, quizzes, forums and groups, streak, level and badges, learning pattern,
 * friendly flags with who to talk to. `audience="staff"` adds contact details and the learner's tickets, threads and
 * doubts (for faculty, mentors and admins).
 */
export function LearnerView({ d, audience, extra, forumBase }: { d: NonNullable<LearnerInsights>; audience: "student" | "staff"; extra?: React.ReactNode; forumBase?: string }) {
  const f = d.facts;
  const cur = d.subjects.filter((s) => s.semester === d.currentSemester);
  const earlier = d.subjects.filter((s) => s.semester < d.currentSemester);
  const avg = cur.length ? Math.round(cur.reduce((a, s) => a + s.pct, 0) / cur.length) : 0;
  const attPct = f.classes.total ? Math.round((100 * f.classes.attended) / f.classes.total) : null;
  const you = audience === "student";
  const earned = d.badges.filter((b) => b.earned).length;
  const p = d.pattern;
  return (
    <div className="space-y-5" data-testid="learner-insights">
      {/* Hero: level, streak, three rings */}
      <section className="ssu-card relative overflow-hidden p-5">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-15" style={{ background: "var(--viz-3)" }} />
        <div className="relative grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-gold" aria-hidden /> <span data-testid="cheer">{you ? d.cheer : `${d.student.name.split(" ")[0]}: ${d.cheer.replace(/^You /, "They ")}`}</span></p>
            <XpBar level={d.level.level} title={d.level.title} xp={d.level.xp} next={d.level.next} from={d.level.from} />
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1" data-testid="streak"><Flame className="h-4 w-4" style={{ color: "var(--viz-1)" }} aria-hidden /> <b>{d.streak.current}</b> day streak</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1"><Trophy className="h-4 w-4" style={{ color: "var(--viz-3)" }} aria-hidden /> Best <b>{d.streak.best}</b></span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1"><Medal className="h-4 w-4" style={{ color: "var(--viz-2)" }} aria-hidden /> <b>{earned}</b>/{d.badges.length} badges</span>
              {d.student.lastSeen ? <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1"><Clock className="h-4 w-4" aria-hidden /> Seen {fromNow(d.student.lastSeen)}</span> : null}
            </div>
          </div>
          <div className="flex flex-wrap justify-around gap-3">
            <figure className="text-center"><Ring value={avg} tone={1} /><figcaption className="mt-1 text-xs text-muted-foreground">Course done</figcaption></figure>
            <figure className="text-center"><Ring value={f.quizzes.avg ?? 0} label={f.quizzes.avg === null ? "–" : undefined} tone={2} /><figcaption className="mt-1 text-xs text-muted-foreground">Quiz average</figcaption></figure>
            <figure className="text-center"><Ring value={attPct ?? 0} label={attPct === null ? "–" : undefined} tone={4} /><figcaption className="mt-1 text-xs text-muted-foreground">Classes joined</figcaption></figure>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tile icon={Video} value={`${f.classes.attended}/${f.classes.total}`} label="Live classes" tone={4} href={you ? "/student/classes" : undefined} />
        <Tile icon={ListChecks} value={f.quizzes.attempts} label="Quizzes taken" hint={`${f.quizzes.passed} passed`} tone={2} href={you ? "/student/quizzes" : undefined} />
        <Tile icon={MessagesSquare} value={f.forum.threads + f.forum.posts} label="Forum posts" tone={1} href={you ? "/student/forums" : undefined} />
        <Tile icon={Users} value={f.groups} label="Study groups" tone={3} href={you ? "/student/groups" : undefined} />
        <Tile icon={HelpCircle} value={f.doubts} label="Doubts asked" tone={2} />
        <Tile icon={LifeBuoy} value={f.tickets.total} label="Help requests" hint={f.tickets.open ? `${f.tickets.open} open` : undefined} tone={3} href={you ? "/helpcenter" : undefined} />
        <Tile icon={GraduationCap} value={f.results.sgpa ?? "–"} label="Latest SGPA" hint={f.results.failed ? `${f.results.failed} to clear` : undefined} tone={4} href={you ? "/student/results" : undefined} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card title={you ? "Heads-up and who can help" : "Flags and who should act"} icon={Shield}>
          {!d.flags.length ? <p className="flex items-center gap-2 text-sm"><Star className="h-4 w-4 text-gold" aria-hidden /> All clear. {you ? "Keep doing what you're doing!" : "Nothing to flag right now."}</p> : (
            <ul className="space-y-2" data-testid="flags">
              {d.flags.map((x) => { const S = FLAG_STYLE[x.tone]; const href = talkHref(x, audience, d.subjects); return (
                <li key={x.key} className={cn("flex items-start gap-3 rounded-xl border p-3", S.cls)}>
                  <S.icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                  <div className="min-w-0 flex-1"><div className="font-semibold">{x.title}</div><p className="text-sm text-muted-foreground">{x.text}</p>
                    {x.talkTo ? <div className="mt-1.5 text-sm">{href ? <Link href={href} className="font-semibold text-primary hover:underline">Talk to {x.talkTo.name} →</Link> : <span>Who helps: <b>{x.talkTo.name}</b> <span className="text-muted-foreground">({x.talkTo.role === "faculty" ? `teacher, ${x.talkTo.subject}` : x.talkTo.role})</span></span>}</div> : null}
                  </div>
                </li>
              ); })}
            </ul>
          )}
        </Card>
        <Card title={you ? "Your learning pattern" : "Learning pattern"} icon={Sun}>
          <ul className="mb-3 space-y-1 text-sm" data-testid="pattern">
            <li><CalendarDays className="mr-1.5 inline h-4 w-4 text-muted-foreground" aria-hidden />{p.peakDay ? <>Most active on <b>{p.peakDay}s</b>{p.peakPart ? <>, usually in the <b>{p.peakPart.toLowerCase()}</b></> : null}</> : "No study pattern yet"}</li>
            <li><Zap className="mr-1.5 inline h-4 w-4 text-muted-foreground" aria-hidden /><b>{p.activeDays28}</b> active days in the last 4 weeks ({p.consistency})</li>
            {p.style ? <li><Award className="mr-1.5 inline h-4 w-4 text-muted-foreground" aria-hidden />Learns mostly by <b>{p.style}</b></li> : null}
          </ul>
          <StudyHeatmap grid={p.grid} />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Semester ${d.currentSemester} subjects`} icon={BookOpen}>
          <BarList unit="%" max={100} rows={cur.map((s) => ({ label: `${s.code} · ${s.name}`, value: s.pct, note: s.quizAvg !== null ? `quiz ${s.quizAvg}%` : undefined, href: you ? `/student/subjects/${s.id}` : undefined, tone: s.pct >= 60 ? 4 : s.pct >= 25 ? 2 : 1 }))} empty="No subjects yet." />
          {earlier.length ? <details className="mt-3 text-sm"><summary className="cursor-pointer text-muted-foreground">Earlier semesters ({earlier.length} subjects, still open)</summary><div className="mt-2"><BarList unit="%" max={100} tone={2} rows={earlier.map((s) => ({ label: `Sem ${s.semester} · ${s.code}`, value: s.pct, href: you ? `/student/subjects/${s.id}` : undefined }))} /></div></details> : null}
        </Card>
        <Card title="Quiz scores (latest 10)" icon={Target}>
          {d.quizTrend.length ? <Columns data={d.quizTrend.map((q, i) => ({ label: `${i + 1}`, value: q.value }))} unit="%" tone={2} /> : <p className="text-sm text-muted-foreground">{you ? "Take a quiz to see your trend here." : "No quiz attempts yet."}</p>}
        </Card>
      </div>

      <Card title={`Badges · ${earned} earned`} icon={Medal}>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9" data-testid="badges">
          {d.badges.map((b) => { const I = BADGE_ICON[b.key] ?? Star; return (
            <li key={b.key} title={b.earned ? b.label : `Locked: ${b.hint}`} className={cn("flex flex-col items-center gap-1 rounded-xl p-2 text-center", b.earned ? "bg-gold/15" : "bg-muted/60 opacity-60")}>
              <span className={cn("flex h-11 w-11 items-center justify-center rounded-full", b.earned ? "bg-gold text-ink shadow" : "bg-muted text-muted-foreground")}>{b.earned ? <I className="h-5 w-5" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}</span>
              <span className="text-[11px] font-semibold leading-tight">{b.label}</span>
              {!b.earned ? <span className="text-[10px] leading-tight text-muted-foreground">{b.hint}</span> : <span className="sr-only">earned</span>}
            </li>
          ); })}
        </ul>
      </Card>

      {d.staff ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card title="Contact" icon={Phone}>
            <ul className="space-y-1.5 text-sm">
              {d.staff.email ? <li><Mail className="mr-1.5 inline h-4 w-4 text-muted-foreground" aria-hidden /><a className="text-primary hover:underline" href={`mailto:${d.staff.email}`}>{d.staff.email}</a></li> : null}
              {d.staff.mobile ? <li><Phone className="mr-1.5 inline h-4 w-4 text-muted-foreground" aria-hidden /><a className="text-primary hover:underline" href={`tel:${d.staff.mobile}`}>{d.staff.mobile}</a></li> : null}
              <li className="pt-1 text-muted-foreground">Mentor: <b className="text-foreground">{d.mentor?.name ?? "not assigned"}</b>{d.mentor?.email ? <> · <a className="text-primary hover:underline" href={`mailto:${d.mentor.email}`}>{d.mentor.email}</a></> : null}</li>
              <li className="text-muted-foreground">Risk: <StatusBadge status={d.risk.level} /> {d.risk.reasons.slice(0, 2).join(", ")}</li>
              {d.staff.groups.length ? <li className="text-muted-foreground">Groups: {d.staff.groups.join(", ")}</li> : null}
            </ul>
          </Card>
          <Card title="Help requests" icon={LifeBuoy}>
            {!d.staff.tickets.length ? <p className="text-sm text-muted-foreground">None</p> : <ul className="space-y-1.5 text-sm">{d.staff.tickets.slice(0, 6).map((t) => <li key={t.id} className="flex items-center gap-2"><Link href={`/helpcenter/${t.id}`} className="min-w-0 flex-1 truncate hover:underline"><span className="font-mono text-xs text-muted-foreground">{t.ticket_no}</span> {t.subject}</Link><StatusBadge status={t.status} /></li>)}</ul>}
          </Card>
          <Card title="Threads and doubts" icon={MessagesSquare}>
            <ul className="space-y-1.5 text-sm">
              {d.staff.threads.slice(0, 4).map((t) => <li key={t.id} className="flex gap-2">{forumBase ? <Link href={`${forumBase}/${t.id}`} className="min-w-0 flex-1 truncate hover:underline">{t.title}</Link> : <span className="min-w-0 flex-1 truncate">{t.title}</span>}<Badge variant="outline">{t.reply_count} replies</Badge></li>)}
              {d.staff.doubts.slice(0, 4).map((x) => <li key={x.room} className="truncate text-muted-foreground"><HelpCircle className="mr-1 inline h-3.5 w-3.5" aria-hidden />“{x.body.slice(0, 70)}” · {fromNow(x.at)}</li>)}
              {!d.staff.threads.length && !d.staff.doubts.length ? <li className="text-muted-foreground">None yet</li> : null}
            </ul>
          </Card>
        </div>
      ) : null}
      {extra}
    </div>
  );
}
