import { notFound, redirect } from "next/navigation";
import { FileCheck2, Printer } from "lucide-react";
import { PageHeader, LinkButton } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { requireFaculty } from "@/lib/faculty/guard";
import { loadPaper, paperAccess } from "@/lib/qp";
import type { QpStatus } from "@/lib/qp-rules";
import { PaperPreview, PaperTrail } from "@/components/qp/preview";
import { QuestionPaperBuilder } from "../builder";
import { builderSubjects } from "../data";

export const dynamic = "force-dynamic";

export default async function QuestionPaperPage({ params }: { params: Promise<{ paperId: string }> }) {
  const user = await requireFaculty();
  const { paperId } = await params;
  const full = await loadPaper(paperId);
  if (!full) redirect("/faculty/question-papers?gone=1"); // removed paper (e.g. an old notification link)
  const access = await paperAccess(user, full.row);
  if (!access.view) notFound();
  const st = full.row.status as QpStatus;
  const remark = st === "changes_requested" ? full.events.find((e) => e.action === "returned") : null;
  return (
    <div>
      <PageHeader title={full.row.title} subtitle={`${full.subject.code} · ${full.subject.name} · version ${full.row.version}`} icon={FileCheck2} crumbs={[{ label: "Question papers", href: "/faculty/question-papers" }, { label: full.row.title }]}
        actions={<><StatusBadge status={st} className="border-white/30 bg-white/15 text-white" /><LinkButton href={`/faculty/question-papers/${paperId}/print`} variant="outline" size="sm"><Printer /> Print</LinkButton></>} />
      {remark ? <p role="status" className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"><b>{remark.by} asks for changes:</b> {remark.remarks}</p> : null}
      <div className="grid gap-5 xl:grid-cols-[1fr_300px]">
        {access.edit ? <QuestionPaperBuilder key={full.row.updated_at} subjects={await builderSubjects()} initial={{ ...full.paper }} /> : <PaperPreview paper={full.paper} subject={full.subject} outcomes={full.outcomes} showKey />}
        <PaperTrail status={st} events={full.events} />
      </div>
    </div>
  );
}
