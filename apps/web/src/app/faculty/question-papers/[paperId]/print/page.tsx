import { notFound, redirect } from "next/navigation";
import { requireFaculty } from "@/lib/faculty/guard";
import { loadPaper, paperAccess } from "@/lib/qp";
import { PaperPreview } from "@/components/qp/preview";

export const dynamic = "force-dynamic";

/** Print layout without answers (Ctrl/Cmd + P). */
export default async function PrintQuestionPaper({ params }: { params: Promise<{ paperId: string }> }) {
  const user = await requireFaculty();
  const full = await loadPaper((await params).paperId);
  if (!full) redirect("/faculty/question-papers?gone=1");
  if (!(await paperAccess(user, full.row)).view) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <style>{"@media print { nav, aside, header.sticky, footer.px-6, .no-print { display: none !important; } main { padding: 0 !important; } }"}</style>
      <p className="no-print mb-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Press Ctrl/Cmd + P to print. Answers are not shown.{full.row.status !== "approved" ? " This paper is not approved yet." : ""}</p>
      <PaperPreview paper={full.paper} subject={full.subject} outcomes={full.outcomes} />
    </div>
  );
}
