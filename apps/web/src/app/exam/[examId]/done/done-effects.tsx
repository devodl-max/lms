"use client";
import * as React from "react";
import { useExamHeader } from "../../_components/exam-shell";

/** Resets the exam header and leaves full screen once the attempt is over. */
export function DoneEffects({ examName }: { examName: string }) {
  const header = useExamHeader();
  React.useEffect(() => {
    header.set({ examName, remainingSeconds: null, proctoring: "off", flagCount: 0, offline: false });
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    try {
      Object.keys(localStorage).filter((k) => k.startsWith("ssu-exam-")).forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
