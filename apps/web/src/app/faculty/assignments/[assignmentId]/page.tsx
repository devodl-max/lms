import { notFound } from "next/navigation";
import { ClipboardList, Users } from "lucide-react";
import { PageHeader, LinkButton } from "@/components/ui/blocks";
import { loadAssignmentBuilder } from "../data";
import { AssignmentBuilder } from "../assignment-builder";

export default async function EditAssignmentPage({ params }: PageProps<"/faculty/assignments/[assignmentId]">) {
  const { assignmentId } = await params;
  const data = await loadAssignmentBuilder(assignmentId);
  if (!data.assignment) notFound();
  return (
    <div>
      <PageHeader title={data.assignment.title ?? "Assignment"} subtitle={data.hasSubmissions ? "Students have submitted; rubric changes apply to future grading." : "No submissions yet."} icon={ClipboardList} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Assignments", href: "/faculty/assignments" }, { label: "Edit" }]} actions={<LinkButton href={`/faculty/assignments/${assignmentId}/submissions`} variant="gold"><Users /> Submissions</LinkButton>} />
      <AssignmentBuilder data={data} />
    </div>
  );
}
