"use client";
import * as React from "react";
import { Timer, Save, Send, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { QuestionCard } from "./question-card";
import type { ClientQuestion } from "../_lib/quiz";
import { saveQuizAnswers, submitQuizAttempt } from "@/app/student/quizzes/[quizId]/actions";

/** Quiz attempt UI: palette, optional timer, autosave (debounced + every 15s), submit. */
export function QuizRunner({ attemptId, questions, initialAnswers, startedAt, timeLimitMinutes }: { attemptId: string; questions: ClientQuestion[]; initialAnswers: Record<string, unknown>; startedAt: string; timeLimitMinutes?: number | null }) {
  const [answers, setAnswers] = React.useState<Record<string, unknown>>(initialAnswers ?? {});
  const [idx, setIdx] = React.useState(0);
  const [savedAt, setSavedAt] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [left, setLeft] = React.useState<number | null>(null);
  const answersRef = React.useRef(answers);
  answersRef.current = answers;
  const dirtyRef = React.useRef(dirty);
  dirtyRef.current = dirty;

  const save = React.useCallback(async () => {
    if (!dirtyRef.current) return;
    const r = await saveQuizAnswers(attemptId, answersRef.current).catch(() => null);
    if (r?.ok) {
      setSavedAt(r.at);
      setDirty(false);
      setSaveError(null);
    } else setSaveError(r?.error ?? "Could not save. Check your connection.");
  }, [attemptId]);

  // Debounced autosave 2s after a change, plus a 15s safety tick.
  React.useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => void save(), 2000);
    return () => clearTimeout(t);
  }, [dirty, answers, save]);
  React.useEffect(() => {
    const t = setInterval(() => void save(), 15_000);
    return () => clearInterval(t);
  }, [save]);

  const doSubmit = React.useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await submitQuizAttempt(attemptId, answersRef.current);
    } catch (e) {
      // redirect() throws NEXT_REDIRECT inside the action — anything else is a real error
      const msg = e instanceof Error ? e.message : "";
      if (!msg.includes("NEXT_REDIRECT")) {
        toast.error("Could not submit. Please try again.");
        setSubmitting(false);
      }
    }
  }, [attemptId, submitting]);

  // Timer with auto-submit.
  React.useEffect(() => {
    if (!timeLimitMinutes) return;
    const end = new Date(startedAt).getTime() + timeLimitMinutes * 60_000;
    const tick = () => {
      const l = Math.max(0, Math.floor((end - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) void doSubmit();
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [timeLimitMinutes, startedAt, doSubmit]);

  const answered = (id: string) => answers[id] !== undefined && answers[id] !== null && answers[id] !== "";
  const doneCount = questions.filter((q) => answered(q.id)).length;
  const q = questions[idx];
  const mm = left !== null ? Math.floor(left / 60) : 0, ss = left !== null ? left % 60 : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-2xl border bg-card px-4 py-2 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            {saveError ? <span role="alert" className="text-destructive">{saveError}</span> : savedAt ? <><Save className="h-4 w-4 text-green" /> Saved {new Date(savedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}</> : dirty ? <><Save className="h-4 w-4 animate-pulse" /> Saving…</> : <>Autosave on</>}
          </div>
          {left !== null ? (
            <div className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono font-bold", left < 60 ? "bg-destructive/10 text-destructive animate-pulse" : left < 300 ? "bg-gold/20" : "bg-muted")} aria-live="polite">
              <Timer className="h-4 w-4" /> {mm}:{String(ss).padStart(2, "0")}
            </div>
          ) : null}
        </div>
        {q ? <QuestionCard q={q} index={idx} value={answers[q.id]} onChange={(v) => { setAnswers((a) => ({ ...a, [q.id]: v })); setDirty(true); }} /> : null}
        <div className="flex items-center justify-between">
          <Button variant="outline" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0}>Previous</Button>
          {idx < questions.length - 1 ? (
            <Button onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}>Next</Button>
          ) : (
            <Button variant="success" onClick={() => setConfirm(true)}><Send /> Submit quiz</Button>
          )}
        </div>
      </div>

      <aside className="h-fit rounded-2xl border bg-card p-4 lg:sticky lg:top-20">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-semibold">Questions</span>
          <span className="text-muted-foreground">{doneCount}/{questions.length}</span>
        </div>
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-green transition-all" style={{ width: `${(doneCount / Math.max(1, questions.length)) * 100}%` }} /></div>
        <div className="grid grid-cols-6 gap-1.5 lg:grid-cols-5">
          {questions.map((qq, i) => (
            <button key={qq.id} type="button" onClick={() => setIdx(i)} aria-label={`Question ${i + 1}${answered(qq.id) ? ", answered" : ""}`} className={cn("flex h-9 items-center justify-center rounded-lg border text-xs font-bold", i === idx ? "border-primary bg-primary text-white" : answered(qq.id) ? "border-green/40 bg-green/10 text-green" : "bg-muted text-muted-foreground")}>
              {answered(qq.id) && i !== idx ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
            </button>
          ))}
        </div>
        <Button className="mt-4 w-full" variant="success" onClick={() => setConfirm(true)}><Send /> Submit</Button>
      </aside>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title="Submit quiz?" description={doneCount < questions.length ? `${questions.length - doneCount} question(s) are unanswered.` : "All questions answered."}>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)}>Keep working</Button>
            <Button variant="success" loading={submitting} onClick={doSubmit}>Submit now</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
