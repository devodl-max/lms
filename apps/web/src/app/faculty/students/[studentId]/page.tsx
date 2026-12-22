import { notFound } from "next/navigation";
import { UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { requireFaculty } from "@/lib/faculty/guard";
import { myRoster } from "@/lib/faculty/roster";
import { learnerInsights } from "@/lib/insights/learner";
import { LearnerView } from "@/components/insights/learner-view";
import { AdviceList } from "@/components/insights/advice";

export const dynamic = "force-dynamic";

export default async function FacultyStudentPage({ params }: { params: Promise<{ studentId: string }> }) {
  await requireFaculty();
  const { studentId } = await params;
  const { rows, programs } = await myRoster();
  const r = rows.find((x) => x.id === studentId);
  if (!r) notFound();
  const d = await learnerInsights(studentId, true);
  if (!d) notFound();
  const subjects = programs.find((p) => p.id === r.programId)?.subjects ?? [];
  return (
    <div>
      <PageHeader title={r.name} subtitle={`${r.enrolmentNo} · ${r.program} · ${r.batch} · Semester ${r.semester}`} icon={UserRound} crumbs={[{ label: "My students", href: `/faculty/students?program=${r.programId}` }, { label: r.name }]} />
      <LearnerView d={d} audience="staff" forumBase="/faculty/forums" extra={<AdviceList studentId={studentId} viewer="faculty" subjects={subjects} />} />
    </div>
  );
}
