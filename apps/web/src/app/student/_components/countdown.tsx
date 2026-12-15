"use client";
import * as React from "react";
import { Clock, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

function parts(ms: number) {
  const s = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** "Due in 2d 4h" / "Overdue by 3h" pill that ticks every minute. */
export function Countdown({ to, label = "Due", className }: { to: string; label?: string; className?: string }) {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span className={cn("inline-block h-5 w-20 animate-pulse rounded-full bg-muted", className)} />;
  const diff = new Date(to).getTime() - now;
  const late = diff < 0;
  const soon = !late && diff < 24 * 3600_000;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", late ? "bg-destructive/10 text-destructive" : soon ? "bg-gold/20 text-ink" : "bg-muted text-muted-foreground", className)}>
      {late ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
      {late ? `Overdue by ${parts(diff)}` : `${label} in ${parts(diff)}`}
    </span>
  );
}
