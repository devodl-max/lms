import { notFound } from "next/navigation";
import { FileText, Lock } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { loadPaperBuilder } from "../data";
import { PaperBuilder } from "../paper-builder";

export default async function PaperPage({ params }: PageProps<"/faculty/papers/[paperId]">) {
  const { paperId } = await params;
  const data = await loadPaperBuilder(paperId);
  if (!data.paper) notFound();
  return (
    <div>
      <PageHeader title={data.paper.title} subtitle={`Set ${data.paper.set_no} · ${data.paper.total_marks} marks · ${data.paper.locked ? "Locked — read only" : "Editable"}`} icon={FileText} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Papers", href: "/faculty/papers" }, { label: `Set ${data.paper.set_no}` }]} actions={data.paper.locked ? <Badge variant="gold"><Lock className="h-3 w-3" /> Locked</Badge> : null} />
      <PaperBuilder data={data} />
    </div>
  );
}
