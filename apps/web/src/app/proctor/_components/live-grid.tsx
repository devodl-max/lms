"use client";
import * as React from "react";
import { Camera, Clock, Eye, RefreshCw, ScanFace } from "lucide-react";
import { cn, fmtTime } from "@/lib/utils";
import { EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { fmtDuration } from "@/lib/exam/time";
import { flagLabel } from "@/lib/exam/types";
import { getLiveSessions, type LiveSession } from "../actions";
import { FlagBadge } from "./flags";
import { NoteButton, TerminateButton, ViewButton } from "./attempt-actions";

const POLL_MS = 10_000;

export function LiveGrid({ initial, initialServerNow }: { initial: LiveSession[]; initialServerNow: string }) {
  const [sessions, setSessions] = React.useState(initial);
  const [skew] = React.useState(() => Date.parse(initialServerNow) - Date.now());
  const [now, setNow] = React.useState(() => Date.now() + skew);
  const [updatedAt, setUpdatedAt] = React.useState<Date>(() => new Date());
  const [refreshing, setRefreshing] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setRefreshing(true);
    const r = await getLiveSessions().catch(() => null);
    if (r?.ok) {
      setSessions(r.sessions);
      setUpdatedAt(new Date());
    }
    setRefreshing(false);
  }, []);

  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + skew), 1000);
    const p = setInterval(() => void refresh(), POLL_MS);
    return () => {
      clearInterval(t);
      clearInterval(p);
    };
  }, [refresh, skew]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 animate-pulse rounded-full bg-green" /> Live · {sessions.length} active session{sessions.length === 1 ? "" : "s"} · refreshes every 10 s</span>
        <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-1 hover:text-foreground" aria-label="Refresh now"><RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> updated {fmtTime(updatedAt)}</button>
      </div>
      {!sessions.length ? (
        <EmptyState icon={Eye} title="No exams in progress right now" description="Sessions appear here automatically as students start an exam that is open now. Past flags are in Incidents." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {sessions.map((s) => {
            const elapsed = Math.max(0, (now - Date.parse(s.startedAt)) / 1000);
            const left = Math.max(0, (Date.parse(s.endsAt) - now) / 1000);
            const stale = s.lastSavedAt ? now - Date.parse(s.lastSavedAt) > 90_000 : false;
            const tone = s.recommendation === "terminate" ? "border-destructive/60" : s.recommendation === "review" ? "border-gold/60" : "border-border";
            return (
              <div key={s.attemptId} className={cn("ssu-card overflow-hidden border-2", tone)}>
                <div className="relative aspect-video bg-ink">
                  {s.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.photoUrl} alt="" className="h-full w-full object-cover opacity-80" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-white/60"><Camera className="h-8 w-8" /><span className="text-[11px]">Webcam feed (mock vendor)</span></div>
                  )}
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> LIVE</span>
                  <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">{s.code}</span>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent p-2 text-white">
                    <span className="inline-flex items-center gap-1 font-mono text-sm font-bold"><Clock className="h-3.5 w-3.5" /> {fmtDuration(elapsed)}</span>
                    <span className="text-[11px]">{fmtDuration(left)} left</span>
                  </div>
                  {stale ? <span className="absolute left-2 bottom-9 rounded bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-white">no save &gt; 90 s</span> : null}
                </div>
                <div className="space-y-2 p-3">
                  <div>
                    <div className="truncate font-semibold">{s.subject}</div>
                    <div className="truncate text-xs text-muted-foreground">{s.subjectCode} · {s.examName}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FlagBadge count={s.flagCount} bySeverity={s.bySeverity} />
                    <Badge variant={s.recommendation === "terminate" ? "destructive" : s.recommendation === "review" ? "gold" : "success"}>risk {s.riskScore}</Badge>
                    {s.faceMatch !== null ? <Badge variant="outline" title="Face-match score at check-in"><ScanFace className="h-3 w-3" /> {Math.round(s.faceMatch * 100)}%</Badge> : null}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {s.lastFlag ? <>Last: <span className="font-medium text-foreground">{flagLabel(s.lastFlag.type)}</span>{s.lastFlag.at ? ` at ${fmtTime(s.lastFlag.at)}` : ""}</> : "No flags yet"}
                    {s.tabSwitches ? ` · ${s.tabSwitches} tab switch${s.tabSwitches === 1 ? "" : "es"}` : ""}
                  </div>
                  <div className="flex gap-1.5 pt-1">
                    <ViewButton attemptId={s.attemptId} />
                    <NoteButton attemptId={s.attemptId} />
                    <TerminateButton attemptId={s.attemptId} code={s.code} onDone={() => void refresh()} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
