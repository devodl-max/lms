"use client";
import * as React from "react";
import { Headphones, Video, ListVideo, AlertTriangle, CheckCircle2, XCircle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, Switch } from "@/components/ui/primitives";
import { QuestionCard } from "@/app/student/_components/question-card";
import type { ClientQuestion } from "@/app/student/_lib/quiz";
import { answerEmbeddedQuiz, saveProgress } from "@/app/student/subjects/actions";

export type VideoIndexEntry = { t: number; label: string };
export type Checkpoint = { quizId: string; timestamp: number; title: string; questions: ClientQuestion[] };

declare global {
  interface Window {
    Hls?: {
      isSupported(): boolean;
      new (config?: Record<string, unknown>): { loadSource(url: string): void; attachMedia(el: HTMLMediaElement): void; on(evt: string, cb: (e: string, data: { fatal?: boolean }) => void): void; destroy(): void };
      Events: { ERROR: string };
    };
  }
}

const HLS_CDN = "https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js";
const isHls = (u?: string | null) => !!u && /\.m3u8(\?|$)/i.test(u);
const youtubeId = (u?: string | null) => {
  if (!u) return null;
  const m = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
};

function loadHlsScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.Hls) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${HLS_CDN}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("hls.js failed")));
      return;
    }
    const s = document.createElement("script");
    s.src = HLS_CDN;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("hls.js failed"));
    document.head.appendChild(s);
  });
}

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Chapter video player: mp4 / HLS (native or hls.js from CDN) / YouTube embed, automatic fallback to the
 * backup URL on error, clickable video index, in-video quiz checkpoints, watch-time tracking
 * (content_progress every 15s; the database counts a video as watched after 60% real watch time,
 * accumulated across sittings) and a low-bandwidth audio-only mode.
 */
export function VideoPlayer({ contentItemId, primaryUrl, backupUrl, subtitlesUrl, audioUrl, poster, videoIndex = [], checkpoints = [], initialPosition = 0, initialWatched = 0, initialCompleted = false, durationSeconds, readOnly, className }: { contentItemId: string; initialWatched?: number; initialCompleted?: boolean; primaryUrl?: string | null; backupUrl?: string | null; /** WebVTT subtitles (shown with the CC button). */ subtitlesUrl?: string | null; audioUrl?: string | null; poster?: string | null; videoIndex?: VideoIndexEntry[]; checkpoints?: Checkpoint[]; initialPosition?: number; durationSeconds?: number | null; readOnly?: boolean; className?: string }) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [source, setSource] = React.useState<"primary" | "backup">(primaryUrl ? "primary" : "backup");
  const [audioOnly, setAudioOnly] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [current, setCurrent] = React.useState(initialPosition);
  const [duration, setDuration] = React.useState(durationSeconds ?? 0);
  const [completed, setCompleted] = React.useState(initialCompleted);
  const [watchedNow, setWatchedNow] = React.useState(initialWatched);
  const [activeCp, setActiveCp] = React.useState<Checkpoint | null>(null);
  const [cpAnswers, setCpAnswers] = React.useState<Record<string, unknown>>({});
  const [cpResult, setCpResult] = React.useState<Awaited<ReturnType<typeof answerEmbeddedQuiz>> | null>(null);
  const [cpBusy, setCpBusy] = React.useState(false);
  const doneCps = React.useRef<Set<string>>(new Set());
  // Set while a checkpoint is open, so nothing (keyboard, media keys, a late play() call) can restart the video behind it;
  // cleared by continueVideo once the learner has answered.
  const cpOpen = React.useRef(false);
  const watched = React.useRef(initialWatched);
  const lastTick = React.useRef<number | null>(null);
  const askedDone = React.useRef(false);
  const hlsRef = React.useRef<{ destroy(): void } | null>(null);

  const url = source === "primary" ? primaryUrl : backupUrl;
  const yt = youtubeId(url);
  const mediaSrc = audioOnly && audioUrl ? audioUrl : url;

  // Default to audio-only when the shell has low-bandwidth mode on.
  React.useEffect(() => {
    if (document.documentElement.dataset.lowbw === "1") setAudioOnly(true);
  }, []);

  // Attach source (native / HLS).
  React.useEffect(() => {
    const el = videoRef.current;
    if (!el || !mediaSrc || yt) return;
    setError(null);
    hlsRef.current?.destroy();
    hlsRef.current = null;
    let cancelled = false;
    const fail = (msg: string) => {
      if (cancelled) return;
      if (source === "primary" && backupUrl) {
        setSource("backup");
      } else setError(msg);
    };
    if (isHls(mediaSrc)) {
      if (el.canPlayType("application/vnd.apple.mpegurl")) {
        el.src = mediaSrc;
      } else {
        loadHlsScript()
          .then(() => {
            if (cancelled || !window.Hls) return;
            if (!window.Hls.isSupported()) return fail("HLS not supported in this browser");
            const hls = new window.Hls({ lowLatencyMode: false });
            hls.loadSource(mediaSrc);
            hls.attachMedia(el);
            hls.on(window.Hls.Events.ERROR, (_e, data) => {
              if (data?.fatal) fail("Stream failed");
            });
            hlsRef.current = hls;
          })
          .catch(() => fail("Could not load the player"));
      }
    } else {
      el.src = mediaSrc;
    }
    if (initialPosition > 5) {
      const seek = () => {
        if (el.duration && initialPosition < el.duration - 5) {
          el.currentTime = initialPosition;
          setCurrent(initialPosition);
        }
      };
      el.addEventListener("loadedmetadata", seek, { once: true });
    }
    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSrc, source, yt]);

  // Watch-time tracking: flush to the server every 15s and on unmount.
  const flush = React.useCallback(
    (force = false) => {
      const el = videoRef.current;
      const pos = el?.currentTime ?? current;
      const dur = el?.duration || duration || 0;
      const done = completed || (dur > 0 && pos / dur >= 0.9);
      if (!force && watched.current < 1) return;
      void saveProgress(contentItemId, { position: pos, watchSeconds: watched.current, completed: done })
        .then((r) => { if (r?.completed) setCompleted(true); })
        .catch(() => {});
    },
    [contentItemId, current, duration, completed],
  );
  React.useEffect(() => {
    if (readOnly) return;
    const t = setInterval(() => flush(), 15_000);
    return () => {
      clearInterval(t);
      flush(true);
    };
  }, [flush, readOnly]);

  function onTimeUpdate() {
    const el = videoRef.current;
    if (!el) return;
    const t = el.currentTime;
    if (lastTick.current !== null && !el.paused) watched.current += Math.min(2, Math.max(0, t - lastTick.current));
    lastTick.current = t;
    setCurrent(t);
    setWatchedNow(watched.current);
    if (el.duration && t / el.duration >= 0.9 && !completed && !askedDone.current && !readOnly) {
      askedDone.current = true;
      void saveProgress(contentItemId, { position: t, watchSeconds: watched.current, completed: true })
        .then((r) => { if (r?.completed) setCompleted(true); else askedDone.current = false; })
        .catch(() => { askedDone.current = false; });
    }
    // in-video quiz checkpoint: pause and show the modal
    if (!activeCp) {
      const cp = checkpoints.find((c) => !doneCps.current.has(c.quizId) && t >= c.timestamp && t < c.timestamp + 3);
      if (cp && cp.questions.length) {
        cpOpen.current = true;
        el.pause();
        setCpAnswers({});
        setCpResult(null);
        setActiveCp(cp);
      }
    }
  }

  async function submitCheckpoint() {
    if (!activeCp) return;
    const unanswered = activeCp.questions.some((q) => cpAnswers[q.id] === undefined || cpAnswers[q.id] === "");
    if (unanswered) return;
    setCpBusy(true);
    const r = await answerEmbeddedQuiz(activeCp.quizId, cpAnswers).catch(() => ({ error: "Could not submit" }));
    setCpResult(r);
    setCpBusy(false);
  }
  function continueVideo() {
    if (activeCp) doneCps.current.add(activeCp.quizId);
    cpOpen.current = false;
    setActiveCp(null);
    videoRef.current?.play().catch(() => {});
  }
  function seekTo(t: number) {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = t;
    el.play().catch(() => {});
  }

  // Bar shows real watch time (what counts), not the playhead (the native controls already show that).
  const progressPct = duration > 0 ? Math.min(100, (watchedNow / duration) * 100) : 0;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative overflow-hidden rounded-2xl bg-ink shadow-md">
        {!url ? (
          <div className="flex aspect-video items-center justify-center text-sm text-white/70">No video available</div>
        ) : yt ? (
          <iframe
            title="Lecture video"
            className="aspect-video w-full"
            src={`https://www.youtube.com/embed/${yt}?rel=0&modestbranding=1&start=${Math.floor(initialPosition)}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <>
            <video
              ref={videoRef}
              controls
              controlsList="nodownload"
              disableRemotePlayback
              onContextMenu={(e) => e.preventDefault()}
              playsInline
              preload="metadata"
              poster={poster ?? undefined}
              className={cn("aspect-video w-full", audioOnly && "h-16 bg-ink")}
              onTimeUpdate={onTimeUpdate}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onPlay={(e) => { if (cpOpen.current) e.currentTarget.pause(); }}
              onPause={() => flush()}
              onEnded={() => flush(true)}
              onError={() => {
                if (source === "primary" && backupUrl) setSource("backup");
                else setError("Playback failed");
              }}
            >
              {subtitlesUrl ? <track kind="subtitles" src={subtitlesUrl} srcLang="en" label="English" default /> : null}
            </video>
            {audioOnly ? (
              <div className="absolute inset-x-0 top-0 flex h-[calc(100%-4rem)] flex-col items-center justify-center bg-ink text-white/80">
                {poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30 decorative" />
                ) : null}
                <Headphones className="relative h-10 w-10 text-gold" />
                <div className="relative mt-2 text-sm font-medium">Audio-only mode (saves data)</div>
              </div>
            ) : null}
          </>
        )}
        {error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink/90 text-white">
            <AlertTriangle className="h-8 w-8 text-gold" />
            <div className="text-sm">{error}</div>
            <Button size="sm" variant="gold" onClick={() => { setError(null); setSource(primaryUrl ? "primary" : "backup"); }}><RotateCcw /> Retry</Button>
          </div>
        ) : null}
      </div>

      {/* Controls strip */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Watched" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPct)}>
            <div className="h-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
        {completed ? <span className="inline-flex items-center gap-1 font-semibold text-green" data-testid="video-completed"><CheckCircle2 className="h-3.5 w-3.5" /> Watched</span> : yt ? <span className="text-muted-foreground">Progress is not tracked on the YouTube copy</span> : <span className="text-muted-foreground" data-testid="video-watched">{duration ? `Watched ${fmtT(watchedNow)} of ${fmtT(duration)} · counts at 60%` : ""}</span>}
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">{source === "primary" ? "Primary" : "Backup"}</span>
        {!yt && url ? (
          <label className="inline-flex items-center gap-2">
            {audioOnly ? <Headphones className="h-4 w-4" /> : <Video className="h-4 w-4" />}
            <span>Audio only</span>
            <Switch checked={audioOnly} onCheckedChange={setAudioOnly} aria-label="Audio-only mode" />
          </label>
        ) : null}
        {backupUrl && source === "primary" ? <button type="button" className="underline" onClick={() => setSource("backup")}>Use backup</button> : null}
      </div>

      {/* Video index */}
      {videoIndex.length ? (
        <div className="rounded-2xl border bg-card p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><ListVideo className="h-4 w-4 text-primary" /> Video index</div>
          <ol className="grid gap-1 sm:grid-cols-2">
            {videoIndex.map((v, i) => {
              const active = current >= v.t && (videoIndex[i + 1] ? current < videoIndex[i + 1].t : true);
              return (
                <li key={i}>
                  <button type="button" onClick={() => (yt ? null : seekTo(v.t))} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted", active && "bg-primary/10 font-semibold text-primary")}>
                    <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{fmtT(v.t)}</span>
                    <span className="truncate">{v.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {/* Checkpoint quiz modal — must be answered to continue */}
      <Dialog open={!!activeCp} onOpenChange={() => { /* locked until answered */ }}>
        <DialogContent title={activeCp?.title ?? "Quick check"} description="Answer to continue the video." wide className="[&>button:last-child]:hidden">
          <div className="space-y-3">
            {activeCp?.questions.map((q, i) => (
              <QuestionCard key={q.id} q={q} index={i} value={cpAnswers[q.id]} onChange={(v) => setCpAnswers((a) => ({ ...a, [q.id]: v }))} disabled={!!cpResult} result={cpResult && "perQuestion" in cpResult ? cpResult.perQuestion[q.id] : undefined} />
            ))}
            {cpResult && "error" in cpResult ? <p className="text-sm text-destructive">{cpResult.error}</p> : null}
            {cpResult && "score" in cpResult ? (
              <div className={cn("flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold", cpResult.passed ? "bg-green/10 text-green" : "bg-gold/20 text-ink")}>
                {cpResult.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />} Score {cpResult.score} / {cpResult.max}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              {cpResult ? <Button onClick={continueVideo}>Continue video</Button> : <Button onClick={submitCheckpoint} loading={cpBusy} disabled={!activeCp || activeCp.questions.some((q) => cpAnswers[q.id] === undefined || cpAnswers[q.id] === "")}>Submit answer</Button>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
