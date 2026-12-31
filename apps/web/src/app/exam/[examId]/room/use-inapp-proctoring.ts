"use client";
import * as React from "react";
import { toast } from "sonner";
import type { recordProctoringEvent } from "../actions";
import { grabFrame, startMonitor, videoFor, type AiEvent, type AiStatus, type Monitor } from "../../_components/proctor-ai";
import { currentScreen, hasExtendedDisplay, requestScreenShare } from "../../_components/screen-share";

const SNAPSHOT_MS = 120_000;

/** What the candidate is told when the AI raises a flag. Warnings only: the exam continues and a proctor reviews. */
const WARN: Record<string, string> = {
  no_face: "We cannot see your face. Stay in front of the camera.",
  multiple_faces: "Another person seems to be in view. You must be alone.",
  gaze_away: "Please keep your eyes on the exam screen.",
  phone_detected: "A mobile phone is visible. Put it away, out of reach.",
  object_detected: "Books or notes are visible. Remove them from your desk.",
  audio_detected: "Talking was picked up by the microphone. Stay silent.",
  multiple_monitors: "A second monitor was connected. Disconnect it.",
  screen_share_stopped: "Screen sharing stopped. Share your entire screen to continue.",
};

type ReportType = Parameters<typeof recordProctoringEvent>[0]["type"];

/** Flags and snapshots go to a route, not a server action, so they never queue in front of autosave or submit. */
async function post(body: Record<string, unknown>): Promise<{ ok: boolean; count?: number } | null> {
  try {
    const res = await fetch("/api/exam/proctor-event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: false });
    return (await res.json()) as { ok: boolean; count?: number };
  } catch {
    return null;
  }
}

/**
 * SSU's own proctoring in the exam room: runs the in-browser AI on the camera, keeps the entire screen shared, watches
 * for a second monitor, and saves camera + screen snapshots with every flag and every 2 minutes.
 */
export function useInappProctoring(opts: { enabled: boolean; attemptId: string; camera: MediaStream | null; done: () => boolean; onFlags: (count: number) => void }) {
  const { enabled, attemptId, camera, done, onFlags } = opts;
  const [screenLive, setScreenLive] = React.useState(true);
  const [ai, setAi] = React.useState<AiStatus>({ ready: false, faces: 0 });
  const monitor = React.useRef<Monitor | null>(null);
  const screenVideo = React.useRef<HTMLVideoElement | null>(null);
  const reported = React.useRef(new Set<string>());

  const screenshot = React.useCallback(() => grabFrame(screenVideo.current, 1280, 0.5), []);

  const report = React.useCallback(async (type: ReportType, meta?: Record<string, unknown>) => {
    if (done()) return;
    const camShot = monitor.current?.snapshot(480) ?? undefined;
    const screenShot = screenshot() ?? undefined;
    const r = await post({ attemptId, type, meta, camera: camShot, screen: screenShot });
    if (r?.ok && typeof r.count === "number") onFlags(r.count);
    if (WARN[type]) toast.warning(WARN[type], { duration: 7000, description: "This has been recorded for the proctor." });
  }, [attemptId, done, onFlags, screenshot]);

  // Screen share: reuse the stream from the pre-exam checks; after a reload ask again (overlay in the room).
  const attachScreen = React.useCallback(async (s: MediaStream) => {
    screenVideo.current = await videoFor(s);
    setScreenLive(true);
    s.getVideoTracks()[0]?.addEventListener("ended", () => {
      setScreenLive(false);
      screenVideo.current = null;
      void report("screen_share_stopped");
    });
  }, [report]);

  React.useEffect(() => {
    if (!enabled) return;
    const s = currentScreen();
    if (s) void attachScreen(s);
    else setScreenLive(false);
  }, [enabled, attachScreen]);

  const shareAgain = React.useCallback(async () => {
    const r = await requestScreenShare();
    if (!r.ok) return toast.error(r.error);
    await attachScreen(r.stream);
  }, [attachScreen]);

  // AI on the camera.
  React.useEffect(() => {
    if (!enabled || !camera) return;
    let stopped = false;
    startMonitor(camera, (e: AiEvent) => void report(e.type, e.meta), setAi)
      .then((m) => { if (stopped) m.stop(); else monitor.current = m; })
      .catch((e) => {
        if (!reported.current.has("ai_unavailable")) {
          reported.current.add("ai_unavailable");
          void report("ai_unavailable", { error: String((e as Error)?.message ?? e).slice(0, 200) });
        }
      });
    return () => { stopped = true; monitor.current?.stop(); monitor.current = null; };
  }, [enabled, camera, report]);

  // Second monitor.
  React.useEffect(() => {
    if (!enabled) return;
    let was = hasExtendedDisplay();
    if (was) void report("multiple_monitors", { at_start: true });
    const i = window.setInterval(() => {
      const now = hasExtendedDisplay();
      if (now && !was) void report("multiple_monitors");
      was = now;
    }, 5000);
    return () => window.clearInterval(i);
  }, [enabled, report]);

  // Periodic evidence.
  React.useEffect(() => {
    if (!enabled) return;
    const i = window.setInterval(() => {
      if (done() || !navigator.onLine) return;
      const cam = monitor.current?.snapshot(480) ?? undefined;
      const scr = screenshot() ?? undefined;
      if (cam || scr) void post({ kind: "snapshot", attemptId, camera: cam, screen: scr });
    }, SNAPSHOT_MS);
    return () => window.clearInterval(i);
  }, [enabled, attemptId, done, screenshot]);

  return { screenLive, shareAgain, ai };
}
