import { notFound } from "next/navigation";
import { Target } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { loadOutcomes } from "@/lib/outcomes";
import { OutcomesEditor } from "@/components/outcomes/editor";

export const dynamic = "force-dynamic";

export default async function FacultyOutcomesPage({ params }: { params: Promise<{ subjectId: string }> }) {
  const { subjectId } = await params;
  const s = (await myDistinctSubjects()).find((x) => x.id === subjectId);
  if (!s) notFound();
  const d = await loadOutcomes(subjectId);
  return <div><PageHeader title="Outcomes (CO and PO)" subtitle={`${s.code} · ${s.name}`} icon={Target} crumbs={[{ label: "My subjects", href: "/faculty/subjects" }, { label: s.code, href: `/faculty/subjects/${subjectId}` }, { label: "Outcomes" }]} /><OutcomesEditor subjectId={subjectId} initial={d.outcomes} initialMap={d.map} /></div>;
}
