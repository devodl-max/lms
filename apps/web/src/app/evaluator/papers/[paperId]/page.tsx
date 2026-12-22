import { notFound, redirect } from "next/navigation";
import { FileCheck2 } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/blocks";
import { loadPaper, paperAccess } from "@/lib/qp";
import type { QpStatus } from "@/lib/qp-rules";
import { PaperPreview, PaperTrail } from "@/components/qp/preview";
import { PaperDecision } from "@/components/qp/decision";
import { evaluateQuestionPaper } from "@/app/faculty/question-papers/actions";

export const dynamic = "force-dynamic";

export default async function EvaluatePaperPage({ params }: { params: Promise<{ paperId: string }> }) {
  const user = await requireRole("evaluator");
  const { paperId } = await params;
  const full = await loadPaper(paperId);
  if (!full) redirect("/evaluator/papers?gone=1"); // removed paper (e.g. an old notification link)
  const access = await paperAccess(user, full.row);
  if (!access.view) notFound();
  return (
    <div>
      <PageHeader title={full.row.title} subtitle={`${full.subject.code} · ${full.subject.name} · set by ${full.author}`} icon={FileCheck2} crumbs={[{ label: "Question papers", href: "/evaluator/papers" }, { label: full.row.title }]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <PaperPreview paper={full.paper} subject={full.subject} outcomes={full.outcomes} showKey />
        <div className="space-y-4">{access.evaluate ? <PaperDecision action={evaluateQuestionPaper.bind(null, paperId)} approveLabel="Approve" /> : null}<PaperTrail status={full.row.status as QpStatus} events={full.events} /></div>
      </div>
    </div>
  );
}
