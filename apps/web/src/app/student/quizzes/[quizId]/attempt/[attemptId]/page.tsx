import { notFound, redirect } from "next/navigation";
import { ListChecks } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { getStudentContext, tryAdmin } from "../../../../_lib/data";
import { toClientQuestion } from "../../../../_lib/quiz";
import { QuizRunner } from "../../../../_components/quiz-runner";

export default async function QuizAttemptPage({ params }: PageProps<"/student/quizzes/[quizId]/attempt/[attemptId]">) {
  const { quizId, attemptId } = await params;
  const { user } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: quiz }, { data: attempt }] = await Promise.all([
    supabase.from("quizzes").select("id, title, time_limit_minutes").eq("id", quizId).maybeSingle(),
    supabase.from("quiz_attempts").select("*").eq("id", attemptId).eq("student_id", user.id).eq("quiz_id", quizId).maybeSingle(),
  ]);
  if (!quiz || !attempt) notFound();
  if (attempt.submitted_at) redirect(`/student/quizzes/${quizId}/result/${attemptId}`);
  const ids = attempt.question_ids ?? [];
  const admin = tryAdmin();
  const { data: qs } = admin && ids.length ? await admin.from("question_bank").select("id, type, marks, difficulty, body").in("id", ids) : { data: [] as never[] };
  const byId = new Map((qs ?? []).map((q) => [q.id, q] as const));
  const questions = ids.map((id) => byId.get(id)).filter(Boolean).map((q) => toClientQuestion(q!));

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={quiz.title} subtitle={`${questions.length} questions${quiz.time_limit_minutes ? ` · ${quiz.time_limit_minutes} minutes` : ""} · answers autosave`} icon={ListChecks} />
      {questions.length ? (
        <QuizRunner attemptId={attemptId} questions={questions} initialAnswers={(attempt.answers ?? {}) as Record<string, unknown>} startedAt={attempt.started_at} timeLimitMinutes={quiz.time_limit_minutes} />
      ) : (
        <EmptyState icon={ListChecks} title="Questions unavailable" description="The question bank could not be loaded. Please try again or contact support." />
      )}
    </div>
  );
}
