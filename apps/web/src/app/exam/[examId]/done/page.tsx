import { notFound, redirect } from "next/navigation";
import { CheckCircle2, ClipboardList, FileText, ShieldAlert, Timer } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { examTitle, loadExam, loadOwnAttempt, loadRoomQuestions } from "@/lib/exam/attempt-server";
import { parseFlags, isObjective } from "@/lib/exam/types";
import { fmtDateTime } from "@/lib/utils";
import { LinkButton, StatCard } from "@/components/ui/blocks";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { DoneEffects } from "./done-effects";

export const dynamic = "force-dynamic";

export default async function DonePage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  const user = await requireRole("student");
  const exam = await loadExam(examId);
  if (!exam) notFound();
  const attempt = await loadOwnAttempt(examId, user.id);
  if (!attempt) redirect(`/exam/${examId}/checks`);
  if (attempt.status === "in_progress") redirect(`/exam/${examId}/room`);
  if (attempt.status === "not_started") redirect(`/exam/${examId}/checks`);

  const { questions } = await loadRoomQuestions(attempt.paper_id, attempt.id);
  const answers = (attempt.answers ?? {}) as Record<string, unknown>;
  const answered = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== null && answers[q.id] !== "").length;
  const subjective = questions.filter((q) => !isObjective(q.type)).length;
  const flags = parseFlags(attempt.flags);
  const terminated = attempt.status === "terminated";
  const elapsed = attempt.started_at && attempt.submitted_at ? Math.round((Date.parse(attempt.submitted_at) - Date.parse(attempt.started_at)) / 60000) : null;

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-8">
      <DoneEffects examName={examTitle(exam)} />
      <Card className="overflow-hidden">
        <div className={terminated ? "bg-destructive p-6 text-white" : "ssu-gradient p-6 text-white"}>
          <div className="flex items-center gap-4">
            {terminated ? <ShieldAlert className="h-12 w-12" /> : <CheckCircle2 className="h-12 w-12 text-gold-light" />}
            <div>
              <div className="text-xs uppercase tracking-wide text-white/80">{terminated ? "Attempt terminated" : "Submission received"}</div>
              <h1 className="font-display text-2xl font-semibold">{examTitle(exam)}</h1>
              <p className="text-sm text-white/85">{terminated ? "A proctor ended this attempt. The examination cell will contact you." : `Submitted ${fmtDateTime(attempt.submitted_at)}. Your answers are safely stored.`}</p>
            </div>
          </div>
        </div>
        <CardContent className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Answered" value={`${answered}/${questions.length}`} icon={ClipboardList} tone="green" />
            <StatCard label="Time used" value={elapsed !== null ? `${elapsed} min` : "—"} icon={Timer} tone="gold" />
            <StatCard label="To evaluator" value={subjective} icon={FileText} tone="maroon" hint="subjective questions" />
            <StatCard label="Status" value={<StatusBadge status={attempt.status} />} icon={CheckCircle2} tone="muted" />
          </div>
          <ol className="grid gap-2 text-sm md:grid-cols-3">
            {[
              ["1", "Objective questions were auto-graded the moment you submitted."],
              ["2", subjective ? "Subjective answers go anonymised to an evaluator, then to faculty moderation." : "No subjective questions in this paper."],
              ["3", "Results appear on your dashboard once the batch results are published."],
            ].map(([n, t]) => (
              <li key={n} className="flex items-start gap-2 rounded-xl bg-muted/50 p-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{n}</span>{t}</li>
            ))}
          </ol>
          {flags.length ? <p className="rounded-lg border border-gold/40 bg-gold/10 p-3 text-xs">{flags.length} proctoring event(s) were recorded during this attempt and will be reviewed by the examination cell. Recordings are retained for 5 years.</p> : null}
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/student/exams">Back to my exams</LinkButton>
            <LinkButton href="/student/results" variant="outline">Results</LinkButton>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
