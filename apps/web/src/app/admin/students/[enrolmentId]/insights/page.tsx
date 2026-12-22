import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { learnerInsights } from "@/lib/insights/learner";
import { LearnerView } from "@/components/insights/learner-view";
import { AdviceList } from "@/components/insights/advice";
import { adminCtx } from "../../../_components/p1-lib";

export const dynamic = "force-dynamic";

/** The same learner dashboard the student sees, plus staff details (admins see every learner). */
export default async function AdminStudentInsights({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const { enrolmentId } = await params;
  const { db } = await adminCtx();
  const { data: e } = await db.from("enrolments").select("student_id, enrolment_id").eq("id", enrolmentId).maybeSingle();
  if (!e) notFound();
  const d = await learnerInsights(e.student_id, true);
  if (!d) notFound();
  return (
    <div>
      <PageHeader title={d.student.name} subtitle={`${e.enrolment_id} · learning dashboard`} icon={Sparkles} crumbs={[{ label: "Students", href: "/admin/students" }, { label: e.enrolment_id, href: `/admin/students/${enrolmentId}` }, { label: "Learning dashboard" }]} />
      <LearnerView d={d} audience="staff" extra={<AdviceList studentId={e.student_id} viewer="admin" />} />
    </div>
  );
}
