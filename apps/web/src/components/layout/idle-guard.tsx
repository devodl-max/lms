"use client";
import * as React from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";

const WARN_SECONDS = 60;
const EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * Signs the user out after `minutes` without interaction (platform setting session_limits.idle_minutes),
 * with a one-minute warning. Activity in any tab of the app counts (shared through localStorage).
 */
export function IdleGuard({ minutes, onTimeout }: { minutes: number; onTimeout: () => void }) {
  const [left, setLeft] = React.useState<number | null>(null);
  const last = React.useRef(Date.now());

  React.useEffect(() => {
    if (!minutes || minutes <= 0) return;
    const key = "ssu-last-activity";
    const touch = () => {
      last.current = Date.now();
      try { localStorage.setItem(key, String(last.current)); } catch { /* private mode */ }
    };
    const onStorage = (e: StorageEvent) => { if (e.key === key && e.newValue) last.current = Math.max(last.current, Number(e.newValue)); };
    EVENTS.forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
    window.addEventListener("storage", onStorage);
    const t = setInterval(() => {
      // Watching a lecture or listening to audio is activity, even without touching the mouse.
      if ([...document.querySelectorAll<HTMLMediaElement>("video, audio")].some((m) => !m.paused && !m.ended)) touch();
      const remaining = Math.round((last.current + minutes * 60_000 - Date.now()) / 1000);
      if (remaining <= 0) { clearInterval(t); onTimeout(); return; }
      setLeft(remaining <= WARN_SECONDS ? remaining : null);
    }, 1000);
    return () => {
      clearInterval(t);
      EVENTS.forEach((ev) => window.removeEventListener(ev, touch));
      window.removeEventListener("storage", onStorage);
    };
  }, [minutes, onTimeout]);

  if (left === null) return null;
  return (
    <div role="alertdialog" aria-live="assertive" aria-label="Session ending" data-testid="idle-warning" className="fixed inset-x-0 bottom-4 z-[100] mx-auto flex w-[min(28rem,calc(100%-2rem))] items-center gap-3 rounded-2xl border bg-card p-4 shadow-xl">
      <Clock className="h-6 w-6 shrink-0 text-gold" />
      <div className="flex-1 text-sm"><b>Still there?</b> For your security you will be signed out in {left} s.</div>
      <Button size="sm" onClick={() => { last.current = Date.now(); setLeft(null); }}>Stay signed in</Button>
    </div>
  );
}
