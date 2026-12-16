import * as React from "react";
import { FileText, ShieldCheck, Wallet, UserCheck, PlayCircle, BookOpen, ClipboardList, MessageSquare, Video, ListChecks, CalendarCheck, Eye, Award, TrendingUp, GraduationCap, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Node = { label: string; icon: LucideIcon; hint: string; tone?: "maroon" | "gold" | "green" };

const BEFORE: Node[] = [
  { label: "Apply", icon: FileText, hint: "Online form, OTP verified" },
  { label: "Verify", icon: ShieldCheck, hint: "Documents checked by OL Cell" },
  { label: "Fee", icon: Wallet, hint: "Pay online, instant receipt", tone: "gold" },
  { label: "Enrol", icon: UserCheck, hint: "Enrolment ID, ID card, mentor", tone: "green" },
];
const QUADRANTS: Node[] = [
  { label: "Video lectures", icon: PlayCircle, hint: "Chapter-wise, with in-video quizzes" },
  { label: "Electronic Learning Material (ELM)", icon: BookOpen, hint: "Notes and e-content, read in the portal" },
  { label: "Self-assessment", icon: ClipboardList, hint: "Quizzes & assignments" },
  { label: "Discussion", icon: MessageSquare, hint: "Forums, groups, chat" },
];
const AFTER: Node[] = [
  { label: "Live classes", icon: Video, hint: "Teams, attendance auto-tracked" },
  { label: "Quizzes & assignments", icon: ListChecks, hint: "Internal marks (30%)" },
  { label: "Exam registration", icon: CalendarCheck, hint: "Register, slot" },
  { label: "Proctored exam", icon: Eye, hint: "AI + eye tracking, 5-yr retention" },
  { label: "Results", icon: Award, hint: "Grades, marksheet PDF", tone: "gold" },
  { label: "Promotion", icon: TrendingUp, hint: "Next semester / backlog" },
  { label: "Degree", icon: GraduationCap, hint: "QR-verifiable certificate", tone: "green" },
  { label: "Alumni", icon: Users, hint: "Lifetime read access", tone: "green" },
];

function Arrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("h-5 w-5 shrink-0 text-gold", className)} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12h14" /><path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function NodeCard({ n, step }: { n: Node; step: number }) {
  const tone = n.tone === "gold" ? "bg-gold/20 text-ink" : n.tone === "green" ? "bg-green/10 text-green" : "bg-primary/10 text-primary";
  return (
    <div className="flex w-[8.5rem] shrink-0 flex-col items-center rounded-2xl border bg-card p-3 text-center shadow-sm">
      <div className={cn("relative flex h-12 w-12 items-center justify-center rounded-xl", tone)}>
        <n.icon className="h-6 w-6" />
        <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-maroon text-[10px] font-bold text-white">{step}</span>
      </div>
      <div className="mt-2 text-sm font-semibold leading-tight">{n.label}</div>
      <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{n.hint}</div>
    </div>
  );
}

/**
 * Study-flow infographic: Apply → Verify → Fee → Enrol → Learn (four quadrants) → Live classes → … → Alumni.
 * Pure flex + inline SVG, no chart library; wraps on mobile.
 */
export function StudyFlow({ className, compact }: { className?: string; compact?: boolean }) {
  let step = 0;
  return (
    <div className={cn("rounded-2xl border bg-sand/40 p-4 md:p-6", className)} role="img" aria-label="Study flow: apply, verify, fee, enrol, learn in four quadrants, live classes, quizzes and assignments, exam registration, proctored exam, results, promotion, degree, alumni">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {BEFORE.map((n) => (
          <React.Fragment key={n.label}>
            <NodeCard n={n} step={++step} />
            <Arrow />
          </React.Fragment>
        ))}
        {/* Learn: four quadrants */}
        <div className="relative shrink-0 rounded-2xl border-2 border-gold bg-card p-3 shadow-md">
          <div className="absolute -top-3 left-3 rounded-full bg-maroon px-2.5 py-0.5 text-[11px] font-bold text-white">{++step} · Learn — four quadrants</div>
          <div className={cn("mt-2 grid grid-cols-2 gap-2", compact ? "w-[14rem]" : "w-[16rem]")}>
            {QUADRANTS.map((q) => (
              <div key={q.label} className="flex items-center gap-2 rounded-xl bg-sand/70 p-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><q.icon className="h-4 w-4" /></div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{q.label}</div>
                  {!compact ? <div className="truncate text-[10px] text-muted-foreground">{q.hint}</div> : null}
                </div>
              </div>
            ))}
          </div>
        </div>
        <Arrow />
        {AFTER.map((n, i) => (
          <React.Fragment key={n.label}>
            <NodeCard n={n} step={++step} />
            {i < AFTER.length - 1 ? <Arrow /> : null}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

/** Compact horizontal status timeline for the application tracker. */
export function StatusTimeline({ steps, current, failed }: { steps: { key: string; label: string; icon: LucideIcon }[]; current: number; failed?: boolean }) {
  return (
    <ol className="flex w-full items-start justify-between gap-1 overflow-x-auto" aria-label="Application progress">
      {steps.map((s, i) => {
        const done = i < current, active = i === current;
        return (
          <li key={s.key} className="flex min-w-[4.5rem] flex-1 flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={cn("h-1 flex-1 rounded-full", i === 0 ? "bg-transparent" : done || active ? "bg-green" : "bg-border")} />
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4", done ? "bg-green text-white ring-green/20" : active ? (failed ? "bg-destructive text-white ring-destructive/20" : "bg-primary text-white ring-primary/20") : "bg-muted text-muted-foreground ring-transparent")}>
                <s.icon className="h-5 w-5" />
              </span>
              <span className={cn("h-1 flex-1 rounded-full", i === steps.length - 1 ? "bg-transparent" : done ? "bg-green" : "bg-border")} />
            </div>
            <span className={cn("mt-1.5 text-[11px] font-semibold", active ? "text-primary" : done ? "text-green" : "text-muted-foreground")}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
