import { Layers } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { adminCtx, sp, type SP } from "../../_components/p1-lib";
import { ProgramDetailsForm } from "../program-details-form";

export const dynamic = "force-dynamic";

export default async function NewProgramPage({ searchParams }: PageProps<"/admin/programs/new">) {
  await adminCtx();
  const params = (await searchParams) as SP;
  const error = sp(params, "error");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New program" subtitle="Start with the basics; semesters are created from the duration. Fees, rules and curriculum come next." icon={Layers} crumbs={[{ label: "Programs", href: "/admin/programs" }, { label: "New" }]} />
      <Card>
        <CardHeader><CardTitle>Program details</CardTitle><CardDescription>Code is used in enrolment IDs (e.g. SSU/OL/MBA/2026/0001) and in the admissions-portal feed.</CardDescription></CardHeader>
        <CardContent>
          {error ? <p className="mb-3 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{error}</p> : null}
          <ProgramDetailsForm />
        </CardContent>
      </Card>
    </div>
  );
}
