"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, CloudOff, CloudUpload, Eraser, Eye, Maximize2, MonitorUp, Save, Send, ShieldAlert, WifiOff } from "lucide-react";
import { cn, fmtTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogClose } from "@/components/ui/primitives";
import { fmtDuration } from "@/lib/exam/time";
import { TYPE_LABEL, flagLabel, type AnswerMap, type AnswerValue, type QuestionType, type RoomQuestion, type ScratchpadData } from "@/lib/exam/types";
import { useExamHeader } from "../../_components/exam-shell";
import { Webcam, type WebcamHandle } from "../../_components/webcam";
import { useInappProctoring } from "./use-inapp-proctoring";
import { getAttemptStatus, recordProctoringEvent, saveAnswers, simulateAiFlags, submitAttempt } from "../actions";
import { Palette, isAnswered } from "./palette";
import { QuestionView } from "./question-view";
import { Scratchpad } from "./scratchpad";

type Props = {
  exam: { id: string; title: string; paperTitle: string | null; totalMarks: number; maxMarks: number; graceMinutes: number; tabSwitchLimit: number; aiMonitoring: boolean };
  attempt: { id: string; startedAt: string; lastSavedAt: string | null; answers: AnswerMap; scratchpad: ScratchpadData; flagCount: number };
  questions: RoomQuestion[];
  endsAt: string;
  serverNow: string;
  /** Mock proctoring only: use the synthetic test-mode camera when no webcam is available. */
  simulateCamera?: boolean;
  /** SSU's own proctoring: in-browser AI, full-screen share and evidence snapshots. */
  inapp?: boolean;
};

const AUTOSAVE_MS = 15_000;
const DEBOUNCE_MS = 2_000;
const AI_POLL_MS = 60_000;
const STATUS_POLL_MS = 15_000;
const SECTION_ORDER: QuestionType[] = ["mcq", "true_false", "match", "short", "long", "file_upload"];

type SaveState = "saved" | "dirty" | "saving" | "offline" | "error";

export function ExamRoom({ exam, attempt, questions, endsAt, serverNow, simulateCamera = false, inapp = false }: Props) {
  const router = useRouter();
  const header = useExamHeader();
  const localKey = `ssu-exam-${attempt.id}`;
  const skew = React.useMemo(() => Date.parse(serverNow) - Date.now(), [serverNow]);
  const endsAtMs = React.useMemo(() => Date.parse(endsAt), [endsAt]);

  const [answers, setAnswers] = React.useState<AnswerMap>(attempt.answers);
  const [scratch, setScratch] = React.useState<ScratchpadData>(attempt.scratchpad);
  const [current, setCurrent] = React.useState(0);
  const [remaining, setRemaining] = React.useState(() => Math.max(0, Math.round((endsAtMs - Date.now() - skew) / 1000)));
  const [saveState, setSaveState] = React.useState<SaveState>("saved");
  const [lastSaved, setLastSaved] = React.useState<string | null>(attempt.lastSavedAt);
  const [offline, setOffline] = React.useState(false);
  const [fullscreen, setFullscreen] = React.useState(true);
  const [flagCount, setFlagCount] = React.useState(attempt.flagCount);
  const [tabSwitches, setTabSwitches] = React.useState(0);
  const [terminated, setTerminated] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [sidePanel, setSidePanel] = React.useState<"palette" | "scratch">("palette");

  const latest = React.useRef({ answers, scratch, dirty: false, seq: 0, submitting: false, done: false });
  latest.current.answers = answers;
  latest.current.scratch = scratch;
  const warned = React.useRef(new Set<number>());
  const camRef = React.useRef<WebcamHandle>(null);
  const [camStream, setCamStream] = React.useState<MediaStream | null>(null);
  const isDone = React.useCallback(() => latest.current.done, []);
  const proctor = useInappProctoring({ enabled: inapp, attemptId: attempt.id, camera: camStream, done: isDone, onFlags: setFlagCount });
  const lastBlur = React.useRef(0);

  const marked = React.useMemo(() => new Set(scratch.marked), [scratch.marked]);
  const sections = React.useMemo(() => {
    const groups = new Map<QuestionType, number[]>();
    questions.forEach((q, i) => groups.set(q.type, [...(groups.get(q.type) ?? []), i]));
    return SECTION_ORDER.filter((t) => groups.has(t)).map((t) => ({ type: t, label: TYPE_LABEL[t], indexes: groups.get(t)!, marks: groups.get(t)!.reduce((s, i) => s + questions[i]!.marks, 0) }));
  }, [questions]);
  const q = questions[current];
  const answeredCount = questions.filter((qq) => isAnswered(qq, answers[qq.id])).length;

  /* ---------- local backup (offline / crash recovery) ---------- */
  const writeLocal = React.useCallback(() => {
    try {
      localStorage.setItem(localKey, JSON.stringify({ answers: latest.current.answers, scratch: latest.current.scratch, savedAt: new Date().toISOString() }));
    } catch {
      /* quota or private mode */
    }
  }, [localKey]);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(localKey);
      if (!raw) return;
      const local = JSON.parse(raw) as { answers: AnswerMap; scratch: ScratchpadData; savedAt: string };
      if (local.savedAt && (!attempt.lastSavedAt || Date.parse(local.savedAt) > Date.parse(attempt.lastSavedAt))) {
        setAnswers((a) => ({ ...a, ...local.answers }));
        setScratch((s) => ({ ...s, ...local.scratch }));
        latest.current.dirty = true;
        setSaveState("dirty");
        toast.info("Restored answers saved on this device while you were disconnected.");
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- save ---------- */
  const save = React.useCallback(async (): Promise<boolean> => {
    if (latest.current.done) return false;
    if (!navigator.onLine) {
      writeLocal();
      setSaveState("offline");
      return false;
    }
    setSaveState("saving");
    latest.current.seq += 1;
    const r = await saveAnswers({ attemptId: attempt.id, answers: latest.current.answers, scratchpad: latest.current.scratch, seq: latest.current.seq }).catch(() => ({ ok: false as const, error: "network" }));
    if (r.ok) {
      latest.current.dirty = false;
      setLastSaved(r.savedAt);
      setSaveState("saved");
      try {
        localStorage.removeItem(localKey);
      } catch {
        /* ignore */
      }
      return true;
    }
    writeLocal();
    setSaveState(r.error === "network" ? "offline" : "error");
    if (r.error !== "network" && r.error !== "Time is over") toast.error(`Autosave failed: ${r.error}`);
    return false;
  }, [attempt.id, localKey, writeLocal]);

  const markDirty = React.useCallback(() => {
    latest.current.dirty = true;
    setSaveState((s) => (s === "saving" ? s : "dirty"));
    writeLocal();
  }, [writeLocal]);

  // Debounced save on change + periodic autosave every 15 s.
  React.useEffect(() => {
    if (saveState !== "dirty") return;
    const t = setTimeout(() => void save(), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [saveState, answers, scratch, save]);
  React.useEffect(() => {
    const i = setInterval(() => {
      if (latest.current.dirty) void save();
    }, AUTOSAVE_MS);
    return () => clearInterval(i);
  }, [save]);

  /* ---------- online / offline ---------- */
  React.useEffect(() => {
    const on = () => {
      setOffline(false);
      toast.success("Back online — syncing your answers");
      void save();
    };
    const off = () => {
      setOffline(true);
      writeLocal();
      setSaveState("offline");
    };
    setOffline(!navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [save, writeLocal]);

  /* ---------- submit ---------- */
  const finish = React.useCallback(async (reason: "manual" | "auto") => {
    if (latest.current.submitting || latest.current.done) return;
    latest.current.submitting = true;
    setSubmitting(true);
    const r = await submitAttempt({ attemptId: attempt.id, answers: latest.current.answers, scratchpad: latest.current.scratch, reason }).catch(() => ({ ok: false as const, error: "Network error" }));
    if (!r.ok) {
      latest.current.submitting = false;
      setSubmitting(false);
      writeLocal();
      toast.error(`${r.error}. Your answers are kept on this device; please retry.`);
      return;
    }
    latest.current.done = true;
    try {
      localStorage.removeItem(localKey);
    } catch {
      /* ignore */
    }
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    router.replace(`/exam/${exam.id}/done`);
  }, [attempt.id, exam.id, localKey, router, writeLocal]);

  /* ---------- timer ---------- */
  React.useEffect(() => {
    const tick = () => {
      const rem = Math.max(0, Math.round((endsAtMs - Date.now() - skew) / 1000));
      setRemaining(rem);
      for (const w of [600, 300, 60]) {
        if (rem <= w && !warned.current.has(w)) {
          warned.current.add(w);
          if (rem > 0) toast.warning(`${w / 60} minute${w > 60 ? "s" : ""} remaining`, { duration: 8000 });
        }
      }
      if (rem <= 0 && !latest.current.done) {
        toast.info("Time is up — submitting your answers");
        void finish("auto");
      }
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [endsAtMs, skew, finish]);

  /* ---------- proctoring: tab switch / blur / fullscreen ---------- */
  const report = React.useCallback(async (type: "tab_switch" | "fullscreen_exit", meta?: Record<string, unknown>) => {
    const r = await recordProctoringEvent({ attemptId: attempt.id, type, meta }).catch(() => null);
    if (r?.ok) setFlagCount(r.count);
    if (type === "tab_switch") {
      setTabSwitches((n) => {
        const next = n + 1;
        const limit = r?.ok ? r.limit : exam.tabSwitchLimit;
        if (next >= limit) toast.error(`Tab switch ${next}/${limit}: the proctor has been alerted. Further violations may terminate the exam.`, { duration: 10000 });
        else toast.warning(`Tab/window switch detected (${next}/${limit}). Stay on the exam screen.`, { duration: 6000 });
        return next;
      });
    } else toast.warning("You left full-screen mode. This has been recorded.", { duration: 6000 });
  }, [attempt.id, exam.tabSwitchLimit]);

  React.useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        lastBlur.current = Date.now();
        void report("tab_switch", { via: "visibilitychange" });
      }
    };
    const onBlur = () => {
      if (Date.now() - lastBlur.current < 2000) return;
      lastBlur.current = Date.now();
      void report("tab_switch", { via: "blur" });
    };
    const onFs = () => {
      const fs = !!document.fullscreenElement;
      setFullscreen(fs);
      if (!fs) void report("fullscreen_exit");
    };
    setFullscreen(!!document.fullscreenElement || !document.fullscreenEnabled);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFs);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "p", "u", "s"].includes(e.key.toLowerCase()) && !(e.target as HTMLElement)?.isContentEditable && (e.target as HTMLElement)?.tagName !== "TEXTAREA") e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    const onCtx = (e: Event) => e.preventDefault();
    document.addEventListener("contextmenu", onCtx);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("contextmenu", onCtx);
    };
  }, [report]);

  /* ---------- mock AI monitoring + status poll ---------- */
  React.useEffect(() => {
    if (!exam.aiMonitoring || inapp) return;
    const i = setInterval(async () => {
      if (latest.current.done || !navigator.onLine) return;
      const r = await simulateAiFlags({ attemptId: attempt.id }).catch(() => null);
      if (!r?.ok) return;
      setFlagCount(r.total);
      for (const f of r.flags) toast.message(`AI monitoring: ${flagLabel(f.type)}`, { description: f.note ?? "Please keep your eyes on the screen and stay alone in the room.", icon: <Eye className="h-4 w-4" />, duration: 5000 });
    }, AI_POLL_MS);
    return () => clearInterval(i);
  }, [attempt.id, exam.aiMonitoring, inapp]);

  React.useEffect(() => {
    const i = setInterval(async () => {
      if (latest.current.done || !navigator.onLine) return;
      const r = await getAttemptStatus({ attemptId: attempt.id }).catch(() => null);
      if (!r?.ok) return;
      setFlagCount(r.flagCount);
      if (r.status === "terminated") {
        latest.current.done = true;
        setTerminated(true);
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      } else if (r.status !== "in_progress") {
        latest.current.done = true;
        router.replace(`/exam/${exam.id}/done`);
      }
    }, STATUS_POLL_MS);
    return () => clearInterval(i);
  }, [attempt.id, exam.id, router]);

  /* ---------- header ---------- */
  React.useEffect(() => {
    header.set({ examName: exam.title, remainingSeconds: remaining, proctoring: terminated ? "alert" : tabSwitches >= exam.tabSwitchLimit ? "alert" : flagCount > 0 ? "warning" : "ok", flagCount, offline });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, flagCount, tabSwitches, offline, terminated]);

  // Warn before accidental navigation while in progress.
  React.useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (latest.current.done) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  /* ---------- handlers ---------- */
  function setAnswer(id: string, v: AnswerValue) {
    setAnswers((a) => {
      const next = { ...a };
      if (v === null || v === "" || v === undefined) delete next[id];
      else next[id] = v;
      latest.current.answers = next;
      return next;
    });
    markDirty();
  }
  function toggleMark(id: string) {
    setScratch((s) => {
      const m = s.marked.includes(id) ? s.marked.filter((x) => x !== id) : [...s.marked, id];
      const next = { ...s, marked: m };
      latest.current.scratch = next;
      return next;
    });
    markDirty();
  }
  function patchScratch(patch: Partial<ScratchpadData>) {
    setScratch((s) => {
      const next = { ...s, ...patch };
      latest.current.scratch = next;
      return next;
    });
    markDirty();
  }
  async function enterFullscreen() {
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      toast.error("Could not enter full screen. Please use your browser's full-screen mode (F11).");
    }
  }

  if (terminated) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-6 text-white">
        <div className="max-w-md text-center">
          <ShieldAlert className="mx-auto h-16 w-16 text-destructive" />
          <h1 className="mt-4 font-display text-2xl font-semibold">Attempt terminated by the proctor</h1>
          <p className="mt-2 text-sm text-white/80">Your exam session has been ended for review. Answers saved so far are retained. The examination cell will contact you about the next steps.</p>
          <Button className="mt-6" variant="gold" onClick={() => router.replace(`/exam/${exam.id}/done`)}>View summary</Button>
        </div>
      </div>
    );
  }

  if (!q) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-gold" />
        <h1 className="mt-3 font-display text-xl font-semibold">No paper attached to this exam</h1>
        <p className="mt-1 text-sm text-muted-foreground">The question paper has not been generated yet. Please contact the examination cell.</p>
      </div>
    );
  }

  const sectionIdx = sections.findIndex((s) => s.indexes.includes(current));
  const unanswered = questions.length - answeredCount;

  return (
    <div className="mx-auto grid max-w-[1600px] gap-4 p-3 md:p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      {inapp && !proctor.screenLive ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-6 text-white" role="dialog" aria-modal="true" aria-label="Share your screen">
          <div className="max-w-md text-center">
            <MonitorUp className="mx-auto h-14 w-14 text-gold" />
            <h1 className="mt-4 font-display text-2xl font-semibold">Share your entire screen to continue</h1>
            <p className="mt-2 text-sm text-white/80">Screen sharing is required for this exam. The timer keeps running and your answers are saved. Choose “Entire screen” when the browser asks.</p>
            <Button className="mt-6" variant="gold" onClick={() => void proctor.shareAgain()}><MonitorUp /> Share entire screen</Button>
          </div>
        </div>
      ) : null}
      <div className="min-w-0 space-y-3">
        {offline ? (
          <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"><WifiOff className="h-4 w-4" /> You are offline. Answers are being saved on this device and will sync automatically when the connection returns. The timer keeps running.</div>
        ) : null}
        {!fullscreen ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/50 bg-gold/10 p-3 text-sm"><span className="flex items-center gap-2"><Maximize2 className="h-4 w-4" /> The exam must run in full screen.</span><Button size="sm" onClick={enterFullscreen}><Maximize2 /> Enter full screen</Button></div>
        ) : null}
        {tabSwitches > 0 ? (
          <div className={cn("flex items-center gap-2 rounded-xl border p-3 text-sm", tabSwitches >= exam.tabSwitchLimit ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-gold/50 bg-gold/10")}><AlertTriangle className="h-4 w-4" /> Tab/window switches: {tabSwitches}/{exam.tabSwitchLimit}. Stay on this screen.</div>
        ) : null}

        {/* Section navigation */}
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Sections">
          {sections.map((s, i) => (
            <button key={s.type} role="tab" aria-selected={i === sectionIdx} type="button" onClick={() => setCurrent(s.indexes[0]!)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors", i === sectionIdx ? "border-primary bg-primary text-white" : "bg-card hover:bg-muted")}>
              {s.label} <span className={cn("ml-1 rounded-full px-1.5 text-[10px]", i === sectionIdx ? "bg-white/20" : "bg-muted")}>{s.indexes.length} · {s.marks}m</span>
            </button>
          ))}
        </div>

        {/* Question */}
        <div className="ssu-card p-4 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary font-display text-lg font-bold text-white">{current + 1}</span>
              <div>
                <div className="text-sm font-semibold">Question {current + 1} of {questions.length}</div>
                <div className="text-xs text-muted-foreground">{TYPE_LABEL[q.type]} · {q.marks} mark{q.marks === 1 ? "" : "s"} · {q.difficulty}</div>
              </div>
            </div>
            <Button variant={marked.has(q.id) ? "gold" : "outline"} size="sm" onClick={() => toggleMark(q.id)} aria-pressed={marked.has(q.id)}>
              {marked.has(q.id) ? <BookmarkCheck /> : <Bookmark />} {marked.has(q.id) ? "Marked for review" : "Mark for review"}
            </Button>
          </div>
          <div className="mb-4 whitespace-pre-wrap text-base leading-relaxed">{q.body.text}</div>
          {q.body.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={q.body.image_url} alt="Question figure" className="mb-4 max-h-80 rounded-xl border" />
          ) : null}
          {q.body.hint ? <p className="mb-3 text-xs text-muted-foreground">{q.body.hint}</p> : null}
          <QuestionView key={q.id} q={q} value={answers[q.id]} onChange={(v) => setAnswer(q.id, v)} attemptId={attempt.id} disabled={submitting} />
        </div>

        {/* Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={current === 0}><ChevronLeft /> Previous</Button>
            <Button variant="ghost" onClick={() => setAnswer(q.id, null)} disabled={!isAnswered(q, answers[q.id])}><Eraser /> Clear</Button>
          </div>
          <div className="flex items-center gap-2">
            <SaveIndicator state={saveState} lastSaved={lastSaved} onRetry={() => void save()} />
            {current < questions.length - 1 ? (
              <Button onClick={() => setCurrent((c) => Math.min(questions.length - 1, c + 1))}>Save &amp; next <ChevronRight /></Button>
            ) : (
              <Button variant="success" onClick={() => setConfirmOpen(true)}><Send /> Submit exam</Button>
            )}
          </div>
        </div>
      </div>

      {/* Side panel */}
      <aside className="space-y-3 lg:sticky lg:top-16 lg:self-start">
        <div className="flex gap-1 rounded-xl bg-muted p-1 lg:hidden">
          <button type="button" onClick={() => setSidePanel("palette")} className={cn("flex-1 rounded-lg py-1.5 text-xs font-semibold", sidePanel === "palette" ? "bg-card shadow" : "")}>Palette</button>
          <button type="button" onClick={() => setSidePanel("scratch")} className={cn("flex-1 rounded-lg py-1.5 text-xs font-semibold", sidePanel === "scratch" ? "bg-card shadow" : "")}>Scratchpad</button>
        </div>
        <div className={cn(sidePanel !== "palette" && "hidden lg:block")}>
          <Palette questions={questions} answers={answers} marked={marked} current={current} onJump={setCurrent} />
        </div>
        <div className={cn(sidePanel !== "scratch" && "hidden lg:block")}>
          <Scratchpad value={scratch} onChange={patchScratch} />
        </div>
        <div className="ssu-card flex items-center gap-3 p-3">
          <Webcam ref={camRef} audio={inapp} allowSimulated={simulateCamera} className="h-16 w-24 shrink-0" onStatus={(st) => { if (inapp && st.camera) setCamStream(camRef.current?.stream ?? null); }} />
          <div className="min-w-0 text-xs">
            <div className="flex items-center gap-1.5 font-semibold"><span className={cn("h-2 w-2 animate-pulse rounded-full", !inapp || proctor.ai.ready ? "bg-green" : "bg-gold")} /> {inapp && !proctor.ai.ready ? "Starting AI proctoring…" : "AI proctoring active"}</div>
            <div className="text-muted-foreground">{inapp ? "Face, gaze, objects, audio and screen are monitored." : "Eye-tracking, face & audio monitoring on."} {flagCount ? <Badge variant="destructive" className="ml-1">{flagCount} flag{flagCount === 1 ? "" : "s"}</Badge> : null}</div>
          </div>
        </div>
        <Button variant="success" className="w-full lg:hidden" onClick={() => setConfirmOpen(true)}><Send /> Submit exam</Button>
        <Button variant="success" className="hidden w-full lg:inline-flex" onClick={() => setConfirmOpen(true)}><Send /> Submit exam</Button>
      </aside>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent title="Submit your exam?" description="Once submitted you cannot return to the questions.">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-green/10 p-3"><div className="text-2xl font-bold text-green">{answeredCount}</div><div className="text-xs">answered</div></div>
            <div className={cn("rounded-xl p-3", unanswered ? "bg-destructive/10" : "bg-muted")}><div className={cn("text-2xl font-bold", unanswered ? "text-destructive" : "")}>{unanswered}</div><div className="text-xs">not answered</div></div>
            <div className="rounded-xl bg-gold/15 p-3"><div className="text-2xl font-bold">{marked.size}</div><div className="text-xs">marked</div></div>
          </div>
          <p className="text-sm text-muted-foreground">Time remaining: <strong>{fmtDuration(remaining)}</strong>. {unanswered ? "You still have unanswered questions." : "All questions answered."}</p>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline" disabled={submitting}>Keep writing</Button></DialogClose>
            <Button variant="success" loading={submitting} onClick={() => void finish("manual")}><Send /> Submit now</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SaveIndicator({ state, lastSaved, onRetry }: { state: SaveState; lastSaved: string | null; onRetry: () => void }) {
  const map = {
    saved: { I: Save, t: lastSaved ? `Saved ${fmtTime(lastSaved)}` : "Saved", c: "text-green" },
    dirty: { I: CloudUpload, t: "Unsaved changes", c: "text-muted-foreground" },
    saving: { I: CloudUpload, t: "Saving…", c: "text-muted-foreground animate-pulse" },
    offline: { I: CloudOff, t: "Offline · kept on device", c: "text-destructive" },
    error: { I: CloudOff, t: "Save failed · retry", c: "text-destructive" },
  }[state];
  return (
    <button type="button" onClick={onRetry} className={cn("inline-flex items-center gap-1.5 text-xs", map.c)} aria-live="polite">
      <map.I className="h-3.5 w-3.5" /> {map.t}
    </button>
  );
}
