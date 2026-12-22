import { notFound, redirect } from "next/navigation";
import { FileCheck2 } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/blocks";
import { loadPaper, paperAccess } from "@/lib/qp";
import type { QpStatus } from "@/lib/qp-rules";
import { PaperPreview, PaperTrail } from "@/components/qp/preview";
import { PaperDecision } from "@/components/qp/decision";
import { decideQuestionPaper } from "@/app/faculty/question-papers/actions";

export const dynamic = "force-dynamic";

/** Final approval. Restricted to the super admin; other admins only see the paper's status in the list. */
export default async function ApprovePaperPage({ params }: { params: Promise<{ paperId: string }> }) {
  const user = await requireRole("super_admin");
  const { paperId } = await params;
  const full = await loadPaper(paperId);
  if (!full) redirect("/admin/question-papers?gone=1"); // removed paper (e.g. an old notification link)
  if (full.row.status === "draft") notFound();
  const access = await paperAccess(user, full.row);
  return (
    <div>
      <PageHeader title={full.row.title} subtitle={`${full.subject.code} · ${full.subject.name} · set by ${full.author}${full.evaluator ? `, evaluated by ${full.evaluator}` : ""}`} icon={FileCheck2} crumbs={[{ label: "Question papers", href: "/admin/question-papers" }, { label: full.row.title }]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <PaperPreview paper={full.paper} subject={full.subject} outcomes={full.outcomes} showKey />
        <div className="space-y-4">{access.approve ? <PaperDecision action={decideQuestionPaper.bind(null, paperId)} approveLabel="Approve and seal" /> : null}<PaperTrail status={full.row.status as QpStatus} events={full.events} /></div>
      </div>
    </div>
  );
}
