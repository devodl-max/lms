"use client";
import * as React from "react";
import { toast } from "sonner";
import { Archive, Flag } from "lucide-react";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/primitives";
import { fmtDuration } from "@/lib/exam/time";
import { flagLabel, flagTime, type AttemptFlag, type FlagSeverity } from "@/lib/exam/types";
import { setLegalHold } from "../actions";

export const SEV_CLASS: Record<FlagSeverity, string> = { low: "bg-muted-foreground", medium: "bg-gold", high: "bg-destructive" };

export function FlagBadge({ count, bySeverity, className }: { count: number; bySeverity?: Record<FlagSeverity, number>; className?: string }) {
  const high = bySeverity?.high ?? 0, medium = bySeverity?.medium ?? 0;
  const variant = high ? "destructive" : medium ? "gold" : count ? "muted" : "success";
  return (
    <Badge variant={variant} className={className} title={bySeverity ? `${bySeverity.low} low · ${bySeverity.medium} medium · ${bySeverity.high} high` : undefined}>
      <Flag className="h-3 w-3" /> {count} flag{count === 1 ? "" : "s"}
      {bySeverity && count ? <span className="ml-1 flex items-center gap-0.5">{(["low", "medium", "high"] as const).map((s) => bySeverity[s] ? <span key={s} className={cn("h-1.5 w-1.5 rounded-full", SEV_CLASS[s])} /> : null)}</span> : null}
    </Badge>
  );
}

export function FlagTimeline({ flags, startedAt }: { flags: AttemptFlag[]; startedAt: string | null }) {
  if (!flags.length) return <p className="text-sm text-muted-foreground">No flags were raised.</p>;
  const sorted = flags.slice().sort((a, b) => (flagTime(a, startedAt)?.getTime() ?? a.t ?? 0) - (flagTime(b, startedAt)?.getTime() ?? b.t ?? 0));
  return (
    <ol className="relative ml-2 space-y-3 border-l pl-5">
      {sorted.map((f, i) => {
        const when = flagTime(f, startedAt);
        return (
          <li key={f.id ?? i} className="relative">
            <span className={cn("absolute -left-[27px] top-1 h-3.5 w-3.5 rounded-full ring-4 ring-card", SEV_CLASS[f.severity] ?? "bg-muted-foreground")} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">{flagLabel(f.type)}</span>
              <Badge variant={f.severity === "high" ? "destructive" : f.severity === "medium" ? "gold" : "muted"}>{f.severity}</Badge>
              {f.source ? <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{f.source}</span> : null}
            </div>
            <div className="text-xs text-muted-foreground">
              {when ? fmtDateTime(when) : ""}{typeof f.t === "number" ? ` · +${fmtDuration(f.t)} into exam` : ""}{f.note ? ` · ${f.note}` : ""}
              {f.meta && Object.keys(f.meta).length ? ` · ${Object.entries(f.meta).filter(([k]) => k !== "by").map(([k, v]) => `${k}: ${String(v)}`).join(", ")}` : ""}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** "Retained until <date>" + legal-hold toggle shown on every proctor record. */
export function RetentionNote({ attemptId, retentionUntil, legalHold, compact }: { attemptId: string; retentionUntil: string | null; legalHold: boolean; compact?: boolean }) {
  const [hold, setHold] = React.useState(legalHold);
  const [pending, start] = React.useTransition();
  function toggle(v: boolean) {
    start(async () => {
      const r = await setLegalHold({ attemptId, hold: v });
      if (!r.ok) { toast.error(r.error); return; }
      setHold(r.hold);
      toast.success(r.hold ? "Legal hold set — this record will not be purged" : "Legal hold cleared");
    });
  }
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/40 bg-gold/10", compact ? "px-3 py-2 text-xs" : "p-3 text-sm")}>
      <div className="flex items-center gap-2"><Archive className="h-4 w-4 shrink-0 text-gold" /> <span>Proctoring data retained until <strong>{retentionUntil ? fmtDate(retentionUntil) : "exam date + 5 years"}</strong> (UGC minimum 5 years){hold ? " · on legal hold" : ""}.</span></div>
      <label className="flex items-center gap-2 text-xs font-medium">Legal hold <Switch checked={hold} onCheckedChange={toggle} disabled={pending} aria-label="Legal hold" /></label>
    </div>
  );
}
