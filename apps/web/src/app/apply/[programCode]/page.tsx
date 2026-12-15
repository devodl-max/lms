import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { PublicShell } from "@/components/layout/public-shell";
import { TRACKING_COOKIE, eligibilitySummary, firstInstalment, getConsentText } from "@/lib/apply";
import { normalizeCriteria } from "@/lib/eligibility";
import { getAdapters } from "@/lib/adapters-safe";
import { renderMarkdown } from "@/lib/markdown";
import { inr } from "@/lib/utils";
import { ApplyWizard } from "./wizard";
import { draftFromRow } from "./draft";
import type { DraftState } from "./types";

export const metadata: Metadata = { title: "Apply online" };

export default async function ApplyProgramPage({ params, searchParams }: PageProps<"/apply/[programCode]">) {
  const { programCode } = await params;
  const sp = await searchParams;
  const admin = createAdminClient();
  const { data: program } = await admin.from("programs").select("id, code, name, level, duration_semesters, description, image_url, eligibility_criteria, fee_structure").eq("code", programCode.toUpperCase()).eq("active", true).maybeSingle();
  if (!program) notFound();

  const [{ data: batches }, { data: feeHeads }, consent, adapters] = await Promise.all([
    admin.from("batches").select("id, intake_label, start_date, status").eq("program_id", program.id).neq("status", "completed").order("start_date"),
    admin.from("fee_heads").select("name, amount, instalment_no, due_days").eq("program_id", program.id),
    getConsentText(),
    getAdapters(),
  ]);

  // Existing draft in this browser?
  let draft: DraftState | null = null;
  let otherDraft: { tracking_id: string; code: string; name: string } | null = null;
  const tid = (await cookies()).get(TRACKING_COOKIE)?.value;
  if (tid) {
    const { data: a } = await admin.from("applications").select("*, programs(code, name)").eq("tracking_id", tid).maybeSingle();
    if (a && a.status !== "DRAFT" && a.program_id === program.id) redirect(`/apply/status/${a.tracking_id}`);
    if (a && a.status === "DRAFT") {
      const { programs: p, ...row } = a;
      if (a.program_id === program.id) draft = await draftFromRow(row);
      else if (p) otherDraft = { tracking_id: a.tracking_id, code: p.code, name: p.name };
    }
  }

  const fee = firstInstalment(program.fee_structure, feeHeads ?? []);
  const kycError = typeof sp.kyc_error === "string" ? sp.kyc_error.slice(0, 200) : null;
  return (
    <PublicShell>
      <ApplyWizard
        program={{ id: program.id, code: program.code, name: program.name, level: program.level, duration_semesters: program.duration_semesters, description: program.description, image_url: program.image_url, eligibility: eligibilitySummary(program.eligibility_criteria, program.level), feeSummary: fee ? `${inr(fee.amount)} first instalment` : null, requiredSubjects: normalizeCriteria(program.eligibility_criteria, program.level).subjects }}
        batches={batches ?? []}
        initialDraft={draft}
        otherDraft={otherDraft}
        kycMode={adapters.identity.name === "digilocker" ? "digilocker" : "mock"}
        kycError={kycError}
        consent={{ version: consent.version, html: renderMarkdown(consent.body_md) }}
      />
    </PublicShell>
  );
}
