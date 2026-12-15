import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { canViewTracking } from "@/lib/apply";
import { simplePdf } from "@/lib/pdf-fallback";
import { fmtDateTime, inr } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Fee receipt PDF via `pdf.receipt` (@ssu/pdf); a branded pdf-lib fallback covers any generator error. Stores the file in `receipts/` once. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/receipts/[paymentId]">) {
  const { paymentId } = await ctx.params;
  const admin = createAdminClient();
  const { data: p } = await admin.from("payments").select("*, invoices(*)").eq("id", paymentId).maybeSingle();
  if (!p || !p.invoices) return NextResponse.json({ error: "not found" }, { status: 404 });
  const invoice = p.invoices;
  const { data: app } = invoice.application_id ? await admin.from("applications").select("tracking_id, user_id, email, applicant, programs(code,name)").eq("id", invoice.application_id).maybeSingle() : { data: null };
  const user = await getSessionUser();
  const staff = !!user && user.roles.some((r) => ["admin", "super_admin", "faculty", "mentor"].includes(r));
  const owner = !!user && user.id === p.student_id;
  const viaTracker = !!app && (await canViewTracking(app.tracking_id, app));
  if (!staff && !owner && !viaTracker) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (p.status !== "captured") return NextResponse.json({ error: "payment not captured" }, { status: 409 });

  const { data: profile } = await admin.from("profiles").select("full_name, email").eq("id", p.student_id).maybeSingle();
  const { data: enrolment } = await admin.from("enrolments").select("enrolment_id").eq("student_id", p.student_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const program = (app?.programs as { code: string; name: string } | null) ?? null;
  const name = profile?.full_name || ((app?.applicant ?? {}) as { full_name?: string }).full_name || "Student";
  const lines = (Array.isArray(invoice.line_items) ? invoice.line_items : []) as { name: string; amount: number }[];
  const receiptNo = p.receipt_no ?? `RCPT/${new Date().getFullYear()}/${p.id.slice(0, 6).toUpperCase()}`;

  let bytes: Uint8Array | null = null;
  try {
    const { pdf } = await import("@/lib/pdf-branded");
    bytes = await pdf.receipt({
      receiptNo, invoiceNo: invoice.invoice_no, orderId: p.order_id ?? undefined, studentName: name, email: profile?.email ?? app?.email ?? undefined,
      enrolmentId: enrolment?.enrolment_id ?? undefined, program: program ? `${program.name} (${program.code})` : (invoice.description ?? ""),
      items: lines.length ? lines.map((l) => ({ label: l.name, amount: Number(l.amount) })) : [{ label: invoice.description ?? "Admission fee", amount: Number(p.amount) }],
      total: Number(p.amount), paidAt: invoice.paid_at ?? p.created_at, paymentId: p.payment_id ?? p.order_id ?? p.id, gateway: p.gateway,
    });
  } catch (e) {
    console.warn("[receipts] @ssu/pdf failed, using fallback:", (e as Error).message);
    bytes = null;
  }
  if (!bytes) {
    bytes = await simplePdf("Fee receipt", `Receipt ${receiptNo} · Invoice ${invoice.invoice_no}`, [
      ["Student", name],
      ["Enrolment ID", enrolment?.enrolment_id ?? "—"],
      ["Programme", program ? `${program.name} (${program.code})` : "—"],
      ["Description", invoice.description ?? "Admission fee"],
      ...lines.map((l): [string, string] => [`  ${l.name}`, inr(l.amount)]),
      ["Amount paid", inr(p.amount)],
      ["Paid on", fmtDateTime(invoice.paid_at ?? p.created_at)],
      ["Gateway / reference", `${p.gateway} · ${p.payment_id ?? p.order_id ?? "—"}`],
    ]);
  }
  // store once (best effort)
  if (!p.receipt_pdf_ref) {
    const path = `${p.student_id}/${receiptNo.replace(/\//g, "-")}.pdf`;
    const { error } = await admin.storage.from("receipts").upload(path, bytes, { contentType: "application/pdf", upsert: true });
    if (!error) await admin.from("payments").update({ receipt_pdf_ref: path, receipt_no: receiptNo }).eq("id", p.id);
  }
  await logActivity("fee.receipt_downloaded", "payment", p.id, { receipt_no: receiptNo }, { userId: user?.id, system: !user });
  return new NextResponse(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${receiptNo.replace(/\//g, "-")}.pdf"`, "cache-control": "private, no-store" } });
}
