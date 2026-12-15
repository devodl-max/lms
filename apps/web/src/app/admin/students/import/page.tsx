import { Upload } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { adminCtx } from "../../_components/p1-lib";
import { ImportWizard } from "./import-wizard";

export const dynamic = "force-dynamic";

// Server actions invoked from this page (bulk import) may run longer than a normal render.
export const maxDuration = 120;

export default async function ImportPage() {
  const { db } = await adminCtx();
  const [{ data: programs }, { data: batches }] = await Promise.all([
    db.from("programs").select("id, code, name").eq("active", true).order("code"),
    db.from("batches").select("id, program_id, intake_label").order("start_date", { ascending: false }),
  ]);
  const options = (programs ?? []).map((p) => ({ code: p.code, name: p.name, batches: (batches ?? []).filter((b) => b.program_id === p.id).map((b) => b.intake_label) }));
  return (
    <div>
      <PageHeader title="Bulk student import" subtitle="Upload a CSV/XLSX of students to create accounts, applications, enrolments, invoices and mentor assignments in one go." icon={Upload} crumbs={[{ label: "Students", href: "/admin/students" }, { label: "Import" }]} />
      <ImportWizard programs={options} />
    </div>
  );
}
