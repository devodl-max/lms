import { FileCheck2 } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { requireFaculty } from "@/lib/faculty/guard";
import { QuestionPaperBuilder } from "../builder";
import { builderSubjects } from "../data";

export const dynamic = "force-dynamic";

export default async function NewQuestionPaperPage() {
  await requireFaculty();
  const subjects = await builderSubjects();
  return (
    <div>
      <PageHeader title="New question paper" icon={FileCheck2} crumbs={[{ label: "Question papers", href: "/faculty/question-papers" }, { label: "New" }]} />
      {subjects.length ? <QuestionPaperBuilder subjects={subjects} /> : <EmptyState icon={FileCheck2} title="No subjects assigned" description="The admin assigns subjects to you first." />}
    </div>
  );
}
