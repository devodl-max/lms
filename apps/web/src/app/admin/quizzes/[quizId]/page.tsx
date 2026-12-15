import { notFound } from "next/navigation";
import { ListChecks } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { adminCtx } from "../../_components/p1-lib";
import { loadBuilderData } from "@/app/faculty/quizzes/data";
import { QuizBuilder } from "@/app/faculty/quizzes/quiz-builder";

export const dynamic = "force-dynamic";

/** OL Cell: edit any quiz with the faculty quiz builder. */
export default async function AdminQuizPage({ params }: { params: Promise<{ quizId: string }> }) {
  const { quizId } = await params;
  const { db } = await adminCtx();
  const { data: q } = await db.from("quizzes").select("id, subject_id, chapter:chapters(module:modules(subject_id))").eq("id", quizId).maybeSingle();
  const subjectId = q?.subject_id ?? q?.chapter?.module?.subject_id ?? null;
  if (!q || !subjectId) notFound();
  const { data: subject } = await db.from("subjects").select("id, code, name, program_id").eq("id", subjectId).single();
  if (!subject) notFound();
  const data = await loadBuilderData(quizId, [{ id: subject.id, code: subject.code, name: subject.name }]);
  if (!data.quiz) notFound();
  return (
    <div>
      <PageHeader title={data.quiz.title ?? "Quiz"} subtitle={`${subject.code} · ${subject.name}`} icon={ListChecks} crumbs={[{ label: "Programs", href: "/admin/programs" }, { label: subject.code, href: `/admin/programs/${subject.program_id}/subjects/${subject.id}` }, { label: "Quiz" }]} actions={data.quiz.published ? <Badge variant="gold">Published</Badge> : <Badge variant="muted">Draft</Badge>} />
      <QuizBuilder data={data} basePath="/admin/quizzes" />
    </div>
  );
}
