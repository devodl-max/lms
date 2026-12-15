import type { AcademicRow, ApplicantDetails, Eligibility, EntranceTestRow, KycRecord, WorkRow } from "@/lib/apply";

/** Snapshot of a DRAFT application sent to the client wizard after every step. */
export type DraftState = {
  id: string;
  tracking_id: string;
  status: string;
  current_step: number;
  batch_id: string | null;
  applicant: Partial<ApplicantDetails>;
  academic_history: AcademicRow[];
  entrance_tests: EntranceTestRow[];
  work_experience: WorkRow[];
  abc_id: string | null;
  kyc: KycRecord | null;
  email: string | null;
  mobile: string | null;
  email_verified_at: string | null;
  mobile_verified_at: string | null;
  aadhaar_verified: boolean;
  consent_accepted_at: string | null;
  privacy_version: string | null;
  eligibility_check: Eligibility | null;
  documents: { id: string; type: string; file_ref: string; verification_status: string; remark: string | null }[];
};

export type ActionResult<T = undefined> = { ok: true; draft: DraftState; data?: T } | { ok: false; error: string };

export type ProgramInfo = { id: string; code: string; name: string; level: string; duration_semesters: number; description: string | null; image_url: string | null; eligibility: string; feeSummary: string | null; requiredSubjects: string[] };
export type BatchInfo = { id: string; intake_label: string; start_date: string; status: string };
