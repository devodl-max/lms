"use client";
import * as React from "react";
import { Video, Headphones, Clock, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

/**
 * Join button for a live class. Appears only `leadMinutes` (default 15) before `startsAt`
 * and until `endsAt`; before that it shows a countdown. Audio-only sessions get a badge.
 */
export function JoinButton({ startsAt, endsAt, joinUrl, audioOnly, recordingUrl, leadMinutes = 15, status }: { startsAt: string; endsAt: string; joinUrl?: string | null; audioOnly?: boolean; recordingUrl?: string | null; leadMinutes?: number; status?: string }) {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const start = new Date(startsAt).getTime(), end = new Date(endsAt).getTime();
  if (now === null) return <span className="h-9 w-24 animate-pulse rounded-lg bg-muted" />;
  const open = now >= start - leadMinutes * 60_000 && now <= end && status !== "cancelled";
  const over = now > end || status === "completed";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {audioOnly ? <Badge variant="gold"><Headphones className="h-3 w-3" /> Audio only</Badge> : null}
      {status === "cancelled" ? <Badge variant="destructive">Cancelled</Badge> : null}
      {open ? (
        joinUrl ? (
          <Button asChild size="sm" variant="success" className="animate-pulse">
            <a href={joinUrl} target="_blank" rel="noopener noreferrer"><Video /> Join now</a>
          </Button>
        ) : (
          <Button size="sm" variant="success" disabled><Video /> Link pending</Button>
        )
      ) : over ? (
        recordingUrl ? (
          <Button asChild size="sm" variant="outline"><a href={recordingUrl} target="_blank" rel="noopener noreferrer"><PlayCircle /> Watch recording</a></Button>
        ) : (
          <Badge variant="muted">Ended</Badge>
        )
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground" title={`Join opens ${leadMinutes} minutes before start`}>
          <Clock className="h-3 w-3" /> Opens in {fmt(start - leadMinutes * 60_000 - now)}
        </span>
      )}
    </div>
  );
}
