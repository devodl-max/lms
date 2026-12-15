import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import type { AcademicRow, Address, Eligibility, EntranceTestRow, KycRecord, WorkRow } from "@/lib/apply";
import type { KycLite } from "@/lib/adapters-safe";
import type { Json, Tables } from "@/lib/db/types";
import type { DraftState } from "./types";

const arr = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);

/** Shape a DB row into the wizard snapshot (shared by the page and the server actions). */
export async function draftFromRow(a: Tables<"applications">): Promise<DraftState> {
  const { data: docs } = await createAdminClient().from("application_documents").select("id, type, file_ref, verification_status, remark").eq("application_id", a.id).order("created_at");
  return {
    id: a.id,
    tracking_id: a.tracking_id,
    status: a.status,
    current_step: a.current_step,
    batch_id: a.batch_id,
    applicant: (a.applicant ?? {}) as DraftState["applicant"],
    academic_history: arr<AcademicRow>(a.academic_history),
    entrance_tests: arr<EntranceTestRow>(a.entrance_tests),
    work_experience: arr<WorkRow>(a.work_experience),
    abc_id: a.abc_id,
    kyc: a.kyc && typeof a.kyc === "object" && !Array.isArray(a.kyc) ? (a.kyc as unknown as KycRecord) : null,
    email: a.email,
    mobile: a.mobile,
    email_verified_at: a.email_verified_at,
    mobile_verified_at: a.mobile_verified_at,
    aadhaar_verified: a.aadhaar_verified,
    consent_accepted_at: a.consent_accepted_at,
    privacy_version: a.privacy_version,
    eligibility_check: (a.eligibility_check && typeof a.eligibility_check === "object" && "warnings" in (a.eligibility_check as object) ? a.eligibility_check : null) as Eligibility | null,
    documents: docs ?? [],
  };
}

/* ------------------------------------------------------------------ DigiLocker sessions */
/** Keep the provider state (PKCE verifier, redirect URI…) server-side until the callback / OTP confirm. */
export async function saveIdentitySession(ref: string, applicationId: string, provider: string, state: Record<string, string> = {}) {
  const admin = createAdminClient();
  await admin.from("identity_sessions").delete().lt("expires_at", new Date().toISOString());
  const { error } = await admin.from("identity_sessions").insert({ ref, application_id: applicationId, provider, state: state as unknown as Json });
  if (error) throw new Error(error.message);
}

/** The stored state for this ref, only for the same application and while unexpired. `consume` deletes it (one-time codes). */
export async function loadIdentitySession(ref: string, applicationId: string, consume = false): Promise<Record<string, string> | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("identity_sessions").select("state").eq("ref", ref).eq("application_id", applicationId).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (consume) await admin.from("identity_sessions").delete().eq("ref", ref);
  return data ? (data.state as Record<string, string>) : null;
}

export async function dropIdentitySession(ref: string) {
  await createAdminClient().from("identity_sessions").delete().eq("ref", ref);
}

/** S/O / D/O / W/O "care of" line on Aadhaar → a likely father's / guardian's name for prefill. */
function parentFromCareOf(co?: string): string {
  const m = /^\s*(?:S|D|C)\s*\/\s*O[:\s]+(.+)$/i.exec(co ?? "");
  return m ? m[1].trim() : "";
}

/**
 * Persist a successful DigiLocker eKYC: verified flag, opaque token, the KYC record, and prefill name / DOB / gender /
 * permanent address on the applicant. The Aadhaar number is never received or stored.
 */
export async function applyKyc(app: { id: string; applicant: unknown }, r: { token: string; nameMatch: boolean; kyc?: KycLite; abcId?: string }, source: string) {
  if (!r.kyc) throw new Error("DigiLocker did not return your Aadhaar details. Please try again.");
  const k = r.kyc;
  const address: Address = { line1: k.address.line1, line2: k.address.line2 ?? "", city: k.address.city, state: k.address.state, pincode: k.address.pincode, country: k.address.country ?? "India" };
  const kyc: KycRecord = { source, verified_at: new Date().toISOString(), name_match: r.nameMatch, name: k.name, dob: k.dob, gender: k.gender, care_of: k.careOf, address, abc_id: r.abcId };
  const prev = (app.applicant ?? {}) as Record<string, unknown>;
  const applicant = {
    ...prev,
    full_name: k.name,
    dob: k.dob,
    gender: k.gender,
    // A re-run (e.g. to fetch the ABC ID) must not undo an address the applicant already corrected.
    permanent_address: (prev.permanent_address as Address | undefined) ?? address,
    father_name: prev.father_name || parentFromCareOf(k.careOf),
  };
  const { error } = await createAdminClient()
    .from("applications")
    .update({ aadhaar_verified: true, aadhaar_ref: r.token, kyc: kyc as unknown as Json, applicant: applicant as unknown as Json })
    .eq("id", app.id);
  if (error) throw new Error(error.message);
  await createAdminClient().from("applications").update({ current_step: 3 }).eq("id", app.id).lt("current_step", 3);
  await logActivity("application.identity_verified", "application", app.id, { source, nameMatch: r.nameMatch }, { system: true });
}
