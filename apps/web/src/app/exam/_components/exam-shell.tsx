"use client";
import * as React from "react";
import { Clock, ShieldAlert, ShieldCheck, ShieldOff, WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { TooltipProvider } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { fmtDuration } from "@/lib/exam/time";

export type ProctorStatus = "off" | "ok" | "warning" | "alert";
export type ExamHeaderState = { examName?: string; remainingSeconds?: number | null; proctoring?: ProctorStatus; flagCount?: number; offline?: boolean };

const Ctx = React.createContext<{ state: ExamHeaderState; set: (patch: ExamHeaderState) => void }>({ state: {}, set: () => {} });
export const useExamHeader = () => React.useContext(Ctx);

export function ExamShell({ studentName, children }: { studentName: string; children: React.ReactNode }) {
  const [state, setState] = React.useState<ExamHeaderState>({});
  const set = React.useCallback((patch: ExamHeaderState) => setState((s) => ({ ...s, ...patch })), []);
  const rem = state.remainingSeconds;
  const urgent = typeof rem === "number" && rem <= 300;
  const dot = { off: "bg-muted-foreground", ok: "bg-green", warning: "bg-gold", alert: "bg-destructive" }[state.proctoring ?? "off"];
  const StatusIcon = state.proctoring === "alert" ? ShieldAlert : state.proctoring === "off" ? ShieldOff : ShieldCheck;
  return (
    <Ctx.Provider value={{ state, set }}>
      <TooltipProvider>
        <div className="flex min-h-screen flex-col bg-cream">
          <header className="sticky top-0 z-40 border-b border-gold/30 bg-card/95 backdrop-blur">
            <div className="ssu-gold-line" />
            <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-3 md:px-5">
              <Logo size={32} withText={false} href={null} />
              <div className="hidden min-w-0 sm:block">
                <div className="truncate font-display text-sm font-semibold text-maroon">Sri Sri University · Online Exam</div>
                {state.examName ? <div className="truncate text-xs text-muted-foreground">{state.examName}</div> : null}
              </div>
              <div className="flex-1" />
              {state.offline ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive"><WifiOff className="h-3.5 w-3.5" /> Offline</span>
              ) : null}
              {typeof rem === "number" ? (
                <div className={cn("inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-lg font-bold tabular-nums", urgent ? "border-destructive/40 bg-destructive/10 text-destructive animate-pulse" : "border-gold/40 bg-gold/10 text-ink")} aria-live="polite" aria-label="Time remaining">
                  <Clock className="h-4 w-4" /> {fmtDuration(rem)}
                </div>
              ) : null}
              <div className="hidden items-center gap-2 text-sm md:flex">
                <span className="font-medium">{studentName}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs" title={`Proctoring: ${state.proctoring ?? "off"}`}>
                <span className={cn("h-2.5 w-2.5 rounded-full", dot, state.proctoring === "ok" ? "animate-pulse" : "")} />
                <StatusIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="hidden sm:inline">{state.proctoring === "off" ? "Not monitored" : "Proctored"}</span>
                {state.flagCount ? <span className="ml-1 rounded-full bg-destructive/10 px-1.5 text-[10px] font-bold text-destructive">{state.flagCount}</span> : null}
              </div>
            </div>
          </header>
          <main className="flex-1">{children}</main>
        </div>
      </TooltipProvider>
    </Ctx.Provider>
  );
}
