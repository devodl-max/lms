import { apiHandler, apiJson, paged, pagination, requireApiKey, UUID_RE } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/exams/schedule  (scope exam:read)
 * ?batch_semester_id=<uuid> &from=ISO &to=ISO &type=term_end|backlog|supplementary &page&limit
 */
export const GET = apiHandler(async (request) => {
  const { admin } = await requireApiKey(request, "exam:read");
  const url = new URL(request.url);
  const p = pagination(url, { limit: 100, max: 500 });
  let q = admin
    .from("exams")
    .select(
      "id, starts_at, ends_at, duration_minutes, max_marks, pass_marks, grace_minutes, proctoring_config, subject:subjects(id, code, name, credits), schedule:exam_schedules!inner(id, name, type, batch_semester_id, registration_open, registration_close, batch_semester:batch_semesters(exam_window_start, exam_window_end, batch:batches(intake_label, program:programs(code, name)), semester:semesters(number))), registrations:exam_registrations(count)",
      { count: "exact" },
    );
  const bsId = url.searchParams.get("batch_semester_id");
  if (bsId && UUID_RE.test(bsId)) q = q.eq("schedule.batch_semester_id", bsId);
  const type = url.searchParams.get("type");
  if (type) q = q.eq("schedule.type", type as never);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from) q = q.gte("starts_at", from);
  if (to) q = q.lte("starts_at", to);
  const { data, error, count } = await q.order("starts_at").range(p.from, p.to);
  if (error) throw new Error(error.message);
  return apiJson(paged(data ?? [], count, p));
});
