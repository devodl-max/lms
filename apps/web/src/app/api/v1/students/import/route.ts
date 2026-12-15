import { ApiError, apiHandler, apiJson, readJson, requireApiKey, UUID_RE } from "@/lib/api-auth";
import { notifyUser } from "@/lib/notify";
import { newPasswordSchema, sendPasswordEmail } from "@/lib/password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export interface ImportRow {
  full_name: string;
  email: string;
  mobile?: string;
  /** Program code (MBA) or uuid. */
  program: string;
  /** Batch intake label (Jul-2026) or uuid. */
  batch: string;
  dob?: string;
  gender?: string;
  category?: string;
  /** ERP's own student id, stored on the application for reconciliation. */
  external_id?: string;
  /** Default true: students imported by the ERP have already paid offline. */
  fee_paid?: boolean;
  /** Send the welcome notification (default true). */
  notify?: boolean;
  /**
   * Initial password set by the admissions portal (min 8 chars, a letter and a digit). The learner signs in with
   * email + this password. When omitted, the learner is emailed a one-time "set your password" link instead.
   */
  password?: string;
}

interface RowResult {
  index: number;
  email: string;
  ok: boolean;
  status: "enrolled" | "exists" | "error";
  enrolment_id?: string;
  enrolment_uuid?: string;
  application_id?: string;
  user_id?: string;
  error?: string;
  /** "set" = password from the portal applied; "link_sent" = set-password email sent; "unchanged" = existing account. */
  password?: "set" | "link_sent" | "unchanged";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/v1/students/import  (scope erp:write)
 * Body: ImportRow[] (max 500). For each row: find/create the auth user, create an application in SHORTLISTED,
 * transition to FEE_PAID and run `enrol_from_application` (enrolment id, mentor, batch group, welcome notification).
 * Idempotent per (student, program, batch): existing enrolments are reported as "exists".
 */
export const POST = apiHandler(async (request) => {
  const { admin, name: keyName } = await requireApiKey(request, "erp:write");
  const body = await readJson<unknown>(request);
  const rows = Array.isArray(body) ? (body as ImportRow[]) : Array.isArray((body as { students?: unknown })?.students) ? ((body as { students: ImportRow[] }).students) : null;
  if (!rows) throw new ApiError(400, "Body must be a JSON array of students (or {students: [...]})", "bad_request");
  if (rows.length > 500) throw new ApiError(413, "Max 500 students per request", "too_large");

  const { data: programs } = await admin.from("programs").select("id, code");
  const { data: batches } = await admin.from("batches").select("id, program_id, intake_label");
  const results: RowResult[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] ?? ({} as ImportRow);
    const email = String(r.email ?? "").trim().toLowerCase();
    const res: RowResult = { index: i, email, ok: false, status: "error" };
    try {
      if (!EMAIL_RE.test(email)) throw new Error("invalid email");
      if (!r.full_name?.trim()) throw new Error("full_name required");
      if (r.password !== undefined) {
        const pw = newPasswordSchema.safeParse(String(r.password));
        if (!pw.success) throw new Error(`password: ${pw.error.issues[0]?.message ?? "invalid"}`);
      }
      const program = (programs ?? []).find((p) => p.id === r.program || p.code.toUpperCase() === String(r.program ?? "").toUpperCase());
      if (!program) throw new Error(`unknown program ${r.program}`);
      const batch = (batches ?? []).find((b) => b.program_id === program.id && (b.id === r.batch || b.intake_label.toLowerCase() === String(r.batch ?? "").toLowerCase()));
      if (!batch) throw new Error(`unknown batch ${r.batch} for ${program.code}`);

      // 1. user
      let userId: string | null = null;
      const { data: existingProfile } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
      if (existingProfile) {
        userId = existingProfile.id;
        res.password = "unchanged";
      } else {
        const { data: created, error: cErr } = await admin.auth.admin.createUser({
          email,
          email_confirm: true,
          ...(r.password ? { password: String(r.password) } : {}),
          user_metadata: { full_name: r.full_name.trim(), source: "erp_import" },
        });
        if (cErr || !created.user) throw new Error(`auth user: ${cErr?.message ?? "unknown"}`);
        userId = created.user.id;
        // the auth trigger creates the profile; make sure it is there before we continue
        await admin.from("profiles").upsert({ id: userId, email, full_name: r.full_name.trim(), roles: ["applicant"] }, { onConflict: "id", ignoreDuplicates: true });
        if (r.password) res.password = "set";
        else {
          await sendPasswordEmail(email, "welcome", r.full_name.trim());
          res.password = "link_sent";
        }
      }
      res.user_id = userId;
      if (r.mobile) await admin.from("profiles").update({ mobile: r.mobile }).eq("id", userId).is("mobile", null);

      // 2. already enrolled?
      const { data: existingEnrolment } = await admin
        .from("enrolments")
        .select("id, enrolment_id")
        .eq("student_id", userId)
        .eq("program_id", program.id)
        .eq("batch_id", batch.id)
        .maybeSingle();
      if (existingEnrolment) {
        results.push({ ...res, ok: true, status: "exists", enrolment_id: existingEnrolment.enrolment_id, enrolment_uuid: existingEnrolment.id });
        continue;
      }

      // 3. application
      const now = new Date().toISOString();
      const { data: app, error: aErr } = await admin
        .from("applications")
        .insert({
          program_id: program.id,
          batch_id: batch.id,
          user_id: userId,
          applicant: { full_name: r.full_name.trim(), dob: r.dob ?? null, gender: r.gender ?? null, category: r.category ?? null, external_id: r.external_id ?? null, source: "erp_import", imported_by: keyName },
          email,
          mobile: r.mobile ?? null,
          email_verified_at: now,
          consent_accepted_at: now,
          eligibility_check: { source: "erp", verified: true },
          status: "SHORTLISTED",
          current_step: 6,
          submitted_at: now,
        })
        .select("id")
        .single();
      if (aErr || !app) throw new Error(`application: ${aErr?.message}`);
      res.application_id = app.id;

      // 4. fee + enrolment
      if (r.fee_paid !== false) {
        const { error: tErr } = await admin.rpc("transition_application", { p_application_id: app.id, p_to: "FEE_PAID", p_reason: `ERP import (${keyName}) - fee collected offline` });
        if (tErr) throw new Error(`transition: ${tErr.message}`);
        const { data: enrUuid, error: eErr } = await admin.rpc("enrol_from_application", { p_application_id: app.id });
        if (eErr) throw new Error(`enrol: ${eErr.message}`);
        const { data: enr } = await admin.from("enrolments").select("id, enrolment_id, workspace_email").eq("id", enrUuid).single();
        res.enrolment_uuid = enr?.id;
        res.enrolment_id = enr?.enrolment_id;
        if (r.notify !== false && userId) {
          await notifyUser({ userId, templateKey: "welcome", vars: { enrolment_id: enr?.enrolment_id ?? "", email: enr?.workspace_email ?? email }, link: "/student" }).catch(() => undefined);
        }
        results.push({ ...res, ok: true, status: "enrolled" });
      } else {
        results.push({ ...res, ok: true, status: "enrolled", error: "fee_paid=false: application left in SHORTLISTED (not enrolled)" });
      }
    } catch (e) {
      results.push({ ...res, error: e instanceof Error ? e.message : String(e) });
    }
  }

  await admin.from("activity_logs").insert({
    role: "system",
    action: "erp.students_imported",
    entity_type: "api_key",
    entity_id: keyName,
    meta: { total: rows.length, enrolled: results.filter((x) => x.status === "enrolled").length, exists: results.filter((x) => x.status === "exists").length, errors: results.filter((x) => !x.ok).length },
  });
  const summary = { total: rows.length, enrolled: results.filter((x) => x.status === "enrolled").length, exists: results.filter((x) => x.status === "exists").length, errors: results.filter((x) => !x.ok).length };
  return apiJson({ summary, results }, { status: summary.errors && summary.errors === rows.length ? 422 : 200 });
});

export const GET = apiHandler(async (request) => {
  await requireApiKey(request, ["erp:read", "erp:write"]);
  return apiJson({
    method: "POST",
    body: "ImportRow[]",
    fields: { full_name: "string", email: "string", mobile: "string?", program: "code|uuid", batch: "intake_label|uuid", dob: "YYYY-MM-DD?", gender: "string?", category: "string?", external_id: "string?", fee_paid: "boolean (default true)", notify: "boolean (default true)", password: "string? (min 8, letter + digit; omitted → set-password email)" },
  });
});
