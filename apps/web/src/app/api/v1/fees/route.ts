import { apiHandler, apiJson, paged, pagination, requireApiKey, UUID_RE } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/fees  (scope erp:read)
 * ?status=due,paid &enrolment_id=SSU/OL/... &student=<uuid> &from=YYYY-MM-DD &to=YYYY-MM-DD &page&limit
 * Invoices with their payments (receipt numbers) for ERP reconciliation.
 */
export const GET = apiHandler(async (request) => {
  const { admin } = await requireApiKey(request, "erp:read");
  const url = new URL(request.url);
  const p = pagination(url, { limit: 50, max: 500 });
  let q = admin
    .from("invoices")
    .select(
      "id, invoice_no, description, line_items, amount, status, due_at, paid_at, created_at, student:profiles!student_id(id, full_name, email), enrolment:enrolments(enrolment_id, program:programs(code)), application:applications(tracking_id), payments(id, gateway, order_id, payment_id, amount, status, receipt_no, created_at)",
      { count: "exact" },
    );
  const status = url.searchParams.get("status");
  if (status) q = q.in("status", status.split(",").map((s) => s.trim().toLowerCase()));
  const student = url.searchParams.get("student");
  if (student && UUID_RE.test(student)) q = q.eq("student_id", student);
  const enrolmentId = url.searchParams.get("enrolment_id");
  if (enrolmentId) q = q.eq("enrolment.enrolment_id", decodeURIComponent(enrolmentId)).not("enrolment", "is", null);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from) q = q.gte("created_at", from);
  if (to) q = q.lte("created_at", to.length === 10 ? `${to}T23:59:59Z` : to);
  const { data, error, count } = await q.order("created_at", { ascending: false }).range(p.from, p.to);
  if (error) throw new Error(error.message);
  const totals = (data ?? []).reduce(
    (acc, inv) => {
      acc[inv.status] = (acc[inv.status] ?? 0) + Number(inv.amount);
      return acc;
    },
    {} as Record<string, number>,
  );
  return apiJson({ ...paged(data ?? [], count, p), page_totals: totals, currency: "INR" });
});
