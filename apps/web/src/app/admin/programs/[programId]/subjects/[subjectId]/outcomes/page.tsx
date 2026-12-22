import { notFound } from "next/navigation";
import { Target } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { loadOutcomes } from "@/lib/outcomes";
import { OutcomesEditor } from "@/components/outcomes/editor";
import { adminCtx } from "../../../../../_components/p2-lib";

export const dynamic = "force-dynamic";

export default async function AdminOutcomesPage({ params }: { params: Promise<{ programId: string; subjectId: string }> }) {
  const { programId, subjectId } = await params;
  const { admin } = await adminCtx();
  const { data: s } = await admin.from("subjects").select("code, name, program_id").eq("id", subjectId).maybeSingle();
  if (!s || s.program_id !== programId) notFound();
  const d = await loadOutcomes(subjectId);
  return <div><PageHeader title="Outcomes (CO and PO)" subtitle={`${s.code} · ${s.name}`} icon={Target} crumbs={[{ label: "Programs", href: "/admin/programs" }, { label: s.code, href: `/admin/programs/${programId}/subjects/${subjectId}` }, { label: "Outcomes" }]} /><OutcomesEditor subjectId={subjectId} initial={d.outcomes} initialMap={d.map} /></div>;
}
