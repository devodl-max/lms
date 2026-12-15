import { ListChecks } from "lucide-react";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { loadBuilderData } from "../data";
import { QuizBuilder } from "../quiz-builder";

export default async function NewQuizPage() {
  const data = await loadBuilderData();
  return (
    <div>
      <PageHeader title="New quiz" subtitle="Choose a scope, selection rules or explicit questions, then preview and publish." icon={ListChecks} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Quizzes", href: "/faculty/quizzes" }, { label: "New" }]} />
      {data.subjects.length === 0 ? <EmptyState icon={ListChecks} title="No subjects assigned" description="You need a subject assignment before building quizzes." action={<LinkButton href="/faculty" variant="outline">Back</LinkButton>} /> : <QuizBuilder data={data} />}
    </div>
  );
}
