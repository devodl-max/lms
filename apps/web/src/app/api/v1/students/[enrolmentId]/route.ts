import { ApiError, apiHandler, apiJson, requireApiKey, UUID_RE } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SELECT =
  "id, enrolment_id, status, status_history, current_semester, credits_earned, cgpa, workspace_email, created_at, student:profiles!student_id(id, full_name, email, mobile, gender, category, dob, address, photo_url), program:programs(code, name, duration_semesters), batch:batches(intake_label, start_date, end_date), semester_results(batch_semester_id, sgpa, credits_earned, backlogs, outcome, published_at), invoices(invoice_no, description, amount, status, due_at, paid_at)";

/**
 * GET /api/v1/students/{enrolmentId}  (scope erp:read)
 * `enrolmentId` is the printed enrolment number (URL-encode slashes: SSU%2FOL%2FMBA%2F2026%2F0001) or the enrolment uuid.
 */
export const GET = apiHandler<{ params: Promise<{ enrolmentId: string }> }>(async (request, ctx) => {
  const { admin } = await requireApiKey(request, "erp:read");
  const { enrolmentId } = await ctx.params;
  const id = decodeURIComponent(enrolmentId);
  let q = admin.from("enrolments").select(SELECT);
  q = UUID_RE.test(id) ? q.eq("id", id) : q.eq("enrolment_id", id);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError(404, `No enrolment ${id}`, "not_found");
  return apiJson({ data });
});
