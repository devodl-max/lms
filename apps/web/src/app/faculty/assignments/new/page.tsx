import { ClipboardList } from "lucide-react";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { loadAssignmentBuilder } from "../data";
import { AssignmentBuilder } from "../assignment-builder";

export default async function NewAssignmentPage() {
  const data = await loadAssignmentBuilder();
  return (
    <div>
      <PageHeader title="New assignment" subtitle="Instructions, rubric, deadline, resubmission rules and Turnitin." icon={ClipboardList} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Assignments", href: "/faculty/assignments" }, { label: "New" }]} />
      {data.subjects.length === 0 ? <EmptyState icon={ClipboardList} title="No subjects assigned" action={<LinkButton href="/faculty" variant="outline">Back</LinkButton>} /> : <AssignmentBuilder data={data} />}
    </div>
  );
}
