import { apiHandler, apiJson, paged, pagination, requireApiKey, UUID_RE } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StudentRecord {
  id: string;
  enrolment_id: string;
  status: string;
  current_semester: number;
  credits_earned: number;
  cgpa: number | null;
  workspace_email: string | null;
  created_at: string;
  student: { id: string; full_name: string; email: string | null; mobile: string | null; gender: string | null; category: string | null; dob: string | null } | null;
  program: { code: string; name: string } | null;
  batch: { intake_label: string; start_date: string } | null;
}

const STUDENT_SELECT =
  "id, enrolment_id, status, current_semester, credits_earned, cgpa, workspace_email, created_at, student:profiles!student_id(id, full_name, email, mobile, gender, category, dob), program:programs!inner(code, name), batch:batches!inner(intake_label, start_date)";

/**
 * GET /api/v1/students  (scope erp:read)
 * ?program=MBA|<uuid> &batch=Jul-2026|<uuid> &status=ACTIVE,ENROLLED &q=<name/email> &page=1&limit=25
 */
export const GET = apiHandler(async (request) => {
  const { admin } = await requireApiKey(request, "erp:read");
  const url = new URL(request.url);
  const p = pagination(url);
  let q = admin.from("enrolments").select(STUDENT_SELECT, { count: "exact" });
  const program = url.searchParams.get("program");
  const batch = url.searchParams.get("batch");
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("q");
  if (program) q = UUID_RE.test(program) ? q.eq("program_id", program) : q.eq("program.code", program.toUpperCase());
  if (batch) q = UUID_RE.test(batch) ? q.eq("batch_id", batch) : q.eq("batch.intake_label", batch);
  if (status) q = q.in("status", status.split(",").map((s) => s.trim().toUpperCase()) as never);
  if (search) q = q.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`, { referencedTable: "student" });
  const { data, error, count } = await q.order("created_at", { ascending: false }).range(p.from, p.to);
  if (error) throw new Error(error.message);
  return apiJson(paged((data ?? []) as unknown as StudentRecord[], count, p));
});
