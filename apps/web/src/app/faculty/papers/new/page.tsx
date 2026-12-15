import { FileText } from "lucide-react";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { loadPaperBuilder } from "../data";
import { PaperBuilder } from "../paper-builder";

export default async function NewPaperPage() {
  const data = await loadPaperBuilder();
  return (
    <div>
      <PageHeader title="New question paper" subtitle="Sections with type, count, marks, difficulty mix and chapter coverage. Generation picks random questions from the bank." icon={FileText} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Papers", href: "/faculty/papers" }, { label: "New" }]} />
      {data.subjects.length === 0 ? <EmptyState icon={FileText} title="No subjects assigned" action={<LinkButton href="/faculty" variant="outline">Back</LinkButton>} /> : <PaperBuilder data={data} />}
    </div>
  );
}
