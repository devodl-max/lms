import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { examTitle, finalizeAttempt, loadExam, loadOwnAttempt, loadRoomQuestions } from "@/lib/exam/attempt-server";
import { attemptEndsAt, canStillWrite } from "@/lib/exam/time";
import { parseFlags, parseScratchpad, type AnswerMap } from "@/lib/exam/types";
import { isProctoringSimulated, proctoringVendor } from "@/lib/exam/proctoring";
import { ExamRoom } from "./exam-room";

export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  const user = await requireRole("student");
  const exam = await loadExam(examId);
  if (!exam) notFound();
  const attempt = await loadOwnAttempt(examId, user.id);
  if (!attempt || attempt.status === "not_started" || !attempt.started_at) redirect(`/exam/${examId}/checks`);
  if (attempt.status !== "in_progress") redirect(`/exam/${examId}/done`);

  // Time is over (student came back after the grace window): finalise and show the summary.
  if (!canStillWrite(exam, attempt.started_at)) {
    await finalizeAttempt(attempt.id, "expired");
    redirect(`/exam/${examId}/done`);
  }

  const { questions, totalMarks, paperTitle } = await loadRoomQuestions(attempt.paper_id, attempt.id);
  const cfg = (exam.proctoring_config ?? {}) as { tab_switch_limit?: number; ai_monitoring?: boolean };

  return (
    <ExamRoom
      exam={{ id: exam.id, title: examTitle(exam), paperTitle, totalMarks, maxMarks: Number(exam.max_marks ?? totalMarks), graceMinutes: exam.grace_minutes ?? 0, tabSwitchLimit: Number(cfg.tab_switch_limit ?? 3), aiMonitoring: cfg.ai_monitoring !== false }}
      attempt={{ id: attempt.id, startedAt: attempt.started_at, lastSavedAt: attempt.last_saved_at, answers: (attempt.answers ?? {}) as AnswerMap, scratchpad: parseScratchpad(attempt.scratchpad_data), flagCount: parseFlags(attempt.flags).length }}
      questions={questions}
      endsAt={attemptEndsAt(exam, attempt.started_at).toISOString()}
      serverNow={new Date().toISOString()}
      simulateCamera={isProctoringSimulated()}
      inapp={proctoringVendor() === "inapp"}
    />
  );
}
