import { notFound } from "next/navigation";
import { ListChecks } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { adminCtx } from "../../_components/p1-lib";
import { loadBuilderData } from "@/app/faculty/quizzes/data";
import { QuizBuilder } from "@/app/faculty/quizzes/quiz-builder";

export const dynamic = "force-dynamic";

/** OL Cell: build a chapter / subject quiz for any subject (same builder as faculty). */
export default async function AdminNewQuizPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const subjectId = typeof sp.subject === "string" ? sp.subject : "";
  const { db } = await adminCtx();
  const { data: subject } = await db.from("subjects").select("id, code, name, program_id").eq("id", subjectId).maybeSingle();
  if (!subject) notFound();
  const data = await loadBuilderData(undefined, [{ id: subject.id, code: subject.code, name: subject.name }]);
  return (
    <div>
      <PageHeader title="New quiz" subtitle={`${subject.code} · ${subject.name}. Choose selection rules or explicit questions, then preview and publish.`} icon={ListChecks} crumbs={[{ label: "Programs", href: "/admin/programs" }, { label: subject.code, href: `/admin/programs/${subject.program_id}/subjects/${subject.id}` }, { label: "New quiz" }]} />
      <QuizBuilder data={data} basePath="/admin/quizzes" />
    </div>
  );
}
