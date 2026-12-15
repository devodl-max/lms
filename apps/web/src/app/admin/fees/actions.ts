"use server";
import { nextInvoiceNo, nextReceiptNo } from "@/lib/numbering";
import { fmtDate } from "@/lib/utils";
import { istLocalToIso } from "@/lib/timetable";
import { refundableBalance } from "@/lib/refunds";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, loadAdapters, notifyUsers, ok, receiptPdf, uploadPdf, type ActionResult, type AdminClient } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";

const uuid = z.string().uuid();

/** Invoice and receipt numbers come from database sequences (src/lib/numbering.ts). */
async function nextNo(admin: AdminClient, table: "invoices" | "payments") {
  return table === "invoices" ? nextInvoiceNo(admin) : nextReceiptNo(admin);
}

/* ---------------- Invoices ---------------- */
const invoiceSchema = z.object({
  student_id: uuid,
  description: z.string().min(2).max(200),
  due_at: z.string().min(8),
  items: z.string().min(1),
});
export async function createInvoice(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = invoiceSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;
  // line items: one per line "Label | amount"
  const items = d.items.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [label, amt] = l.split("|").map((s) => s.trim()); return { label: label ?? "Fee", amount: Number(amt ?? 0) }; }).filter((i) => i.amount > 0);
  if (!items.length) return fail("Add at least one line item as `Label | amount`");
  const amount = items.reduce((a, i) => a + i.amount, 0);
  const { data: enr } = await admin.from("enrolments").select("id").eq("student_id", d.student_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const invoice_no = await nextNo(admin, "invoices");
  const { data, error } = await admin.from("invoices").insert({ student_id: d.student_id, enrolment_id: enr?.id ?? null, invoice_no, description: d.description, line_items: items as unknown as Json, amount, due_at: istLocalToIso(d.due_at), status: "due" }).select("id").single();
  if (error) return fail(error.message);
  await notifyUsers(admin, [d.student_id], "fee_due", { amount: amount.toLocaleString("en-IN"), due: fmtDate(istLocalToIso(d.due_at)) }, { link: "/student/fees" });
  await audit("admin.invoice.create", "invoice", data.id, { invoice_no, amount });
  revalidatePath("/admin/fees");
  return ok(`Invoice ${invoice_no} created and student notified`);
}

export async function cancelInvoice(id: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: inv } = await admin.from("invoices").select("id, status, invoice_no").eq("id", id).maybeSingle();
  if (!inv) return fail("Invoice not found");
  if (inv.status === "paid") return fail("Paid invoices cannot be cancelled; raise a refund instead");
  const { error } = await admin.from("invoices").update({ status: "cancelled" }).eq("id", id);
  if (error) return fail(error.message);
  await audit("admin.invoice.cancel", "invoice", id, { invoice_no: inv.invoice_no });
  revalidatePath("/admin/fees");
  return ok(`Invoice ${inv.invoice_no} cancelled`);
}

const paidSchema = z.object({ mode: z.enum(["cash", "dd", "neft", "upi", "cheque", "other"]), reference: z.string().max(100).optional(), paid_at: z.string().optional() });
export async function markPaidOffline(id: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = paidSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { data: inv } = await admin.from("invoices").select("*, enrolments(id, enrolment_id)").eq("id", id).maybeSingle();
  if (!inv) return fail("Invoice not found");
  if (inv.status === "paid") return fail("Already paid");
  if (inv.status === "cancelled") return fail("Invoice is cancelled");
  const paidAt = parsed.data.paid_at ? new Date(istLocalToIso(parsed.data.paid_at)) : new Date();
  const receipt_no = await nextNo(admin, "payments");
  const { data: pay, error } = await admin.from("payments").insert({ invoice_id: inv.id, student_id: inv.student_id, gateway: "offline", payment_id: parsed.data.reference || null, amount: inv.amount, status: "captured", receipt_no, raw: { mode: parsed.data.mode, reference: parsed.data.reference ?? null, by: user.id } as Json, created_at: paidAt.toISOString() }).select("id").single();
  if (error) return fail(error.message);
  const { data: prof } = await admin.from("profiles").select("full_name, email, mobile").eq("id", inv.student_id).single();
  const enrRel = inv.enrolments as unknown as { id: string; enrolment_id: string } | null;
  const { data: progRow } = enrRel ? await admin.from("enrolments").select("programs(name)").eq("id", enrRel.id).single() : { data: null };
  let receiptRef: string | null = null;
  try {
    const items = ((inv.line_items as unknown as { label: string; amount: number }[]) ?? []);
    const bytes = await receiptPdf({ receiptNo: receipt_no, studentName: prof?.full_name ?? "Student", enrolmentId: enrRel?.enrolment_id, program: (progRow?.programs as unknown as { name: string } | null)?.name ?? "—", items: items.length ? items : [{ label: inv.description ?? "Fee", amount: Number(inv.amount) }], total: Number(inv.amount), paidAt: paidAt.toISOString(), paymentId: parsed.data.reference || `offline-${pay.id.slice(0, 8)}`, gateway: `offline/${parsed.data.mode}`, invoiceNo: inv.invoice_no, email: prof?.email ?? undefined, mobile: prof?.mobile ?? undefined });
    receiptRef = await uploadPdf(admin, "receipts", `${inv.student_id}/${receipt_no.replace(/\//g, "-")}.pdf`, bytes);
    await admin.from("payments").update({ receipt_pdf_ref: receiptRef }).eq("id", pay.id);
  } catch { /* receipt PDF is best-effort */ }
  await admin.from("invoices").update({ status: "paid", paid_at: paidAt.toISOString() }).eq("id", inv.id);
  await notifyUsers(admin, [inv.student_id], "fee_paid", { amount: Number(inv.amount).toLocaleString("en-IN"), receipt: receipt_no }, { link: "/student/fees" });
  // If this was an application fee, let the admissions flow (FEE_PAID) pick it up.
  if (inv.application_id) await admin.rpc("transition_application", { p_application_id: inv.application_id, p_to: "FEE_PAID", p_reason: `Offline payment ${receipt_no}`, p_actor: user.id });
  await audit("admin.invoice.mark_paid", "invoice", inv.id, { receipt_no, mode: parsed.data.mode, receipt_pdf: !!receiptRef });
  revalidatePath("/admin/fees");
  return ok(`Marked paid · receipt ${receipt_no}`);
}

/* ---------------- Refunds ---------------- */
const refundReqSchema = z.object({ payment_id: uuid, amount: z.coerce.number().positive(), reason: z.string().min(3).max(500) });
export async function createRefundRequest(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = refundReqSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { data: pay } = await admin.from("payments").select("id, student_id, amount, status").eq("id", parsed.data.payment_id).maybeSingle();
  if (!pay || pay.status !== "captured") return fail("Payment not found or not captured");
  const bal = await refundableBalance(admin, pay.id);
  if (parsed.data.amount > bal.refundable) return fail(`Refund exceeds the refundable balance of ₹${bal.refundable.toLocaleString("en-IN")} (₹${bal.held.toLocaleString("en-IN")} already requested or refunded)`);
  const { data, error } = await admin.from("refunds").insert({ payment_id: pay.id, student_id: pay.student_id, amount: parsed.data.amount, reason: parsed.data.reason, status: "requested" }).select("id").single();
  if (error) return fail(error.message);
  await audit("admin.refund.request", "refund", data.id, { amount: parsed.data.amount });
  revalidatePath("/admin/fees/refunds");
  return ok("Refund request raised");
}

export async function approveRefund(id: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { data: r } = await admin.from("refunds").select("id, status, amount, payment_id").eq("id", id).maybeSingle();
  if (!r) return fail("Refund not found");
  if (r.status !== "requested") return fail(`Cannot approve a ${r.status} refund`);
  const bal = await refundableBalance(admin, r.payment_id, r.id);
  if (Number(r.amount) > bal.refundable) return fail(`Only ₹${bal.refundable.toLocaleString("en-IN")} of this payment is still refundable`);
  const { error } = await admin.from("refunds").update({ status: "approved", approver_id: user.id }).eq("id", id);
  if (error) return fail(error.message);
  await audit("admin.refund.approve", "refund", id);
  revalidatePath("/admin/fees/refunds");
  return ok("Refund approved — process it to send money back");
}

const rejectSchema = z.object({ reason: z.string().min(3).max(500) });
export async function rejectRefund(id: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = rejectSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail("Reason required");
  const { data: r } = await admin.from("refunds").select("id, status, reason, student_id").eq("id", id).maybeSingle();
  if (!r) return fail("Refund not found");
  if (!["requested", "approved"].includes(r.status)) return fail(`Cannot reject a ${r.status} refund`);
  const { error } = await admin.from("refunds").update({ status: "rejected", approver_id: user.id, reason: `${r.reason ?? ""}\n[Rejected] ${parsed.data.reason}`.trim() }).eq("id", id);
  if (error) return fail(error.message);
  await notifyUsers(admin, [r.student_id], "refund_rejected", {}, { titleOverride: "Refund request not approved", bodyOverride: `Your refund request was not approved. Reason: ${parsed.data.reason}`, link: "/student/fees", channels: ["dashboard", "email"] });
  await audit("admin.refund.reject", "refund", id, { reason: parsed.data.reason });
  revalidatePath("/admin/fees/refunds");
  return ok("Refund rejected and student notified");
}

export async function processRefund(id: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { data: r } = await admin.from("refunds").select("*, payments(id, payment_id, invoice_id, amount, raw)").eq("id", id).maybeSingle();
  if (!r) return fail("Refund not found");
  if (r.status !== "approved") return fail(r.status === "processing" ? "This refund is already being processed" : "Approve the refund first");
  // Claim the refund atomically so two officers can never send the same refund to the gateway twice.
  const { data: claimed } = await admin.from("refunds").update({ status: "processing" }).eq("id", id).eq("status", "approved").select("id");
  if (!claimed?.length) return fail("This refund is already being processed");
  const pay = r.payments as unknown as { id: string; payment_id: string | null; invoice_id: string; amount: number; raw: Record<string, unknown> | null };
  let gatewayRefundId = `mock_rfnd_${Date.now().toString(36)}`;
  let via = "mock (inline)";
  const adapters = await loadAdapters();
  if (adapters?.payment) {
    try {
      const res = await adapters.payment.refund({ paymentId: pay.payment_id ?? pay.id, amount: Number(r.amount), reason: r.reason ?? undefined });
      gatewayRefundId = res.refundId; via = `adapter (${res.status})`;
    } catch (err) {
      await admin.from("refunds").update({ status: "approved" }).eq("id", id); // release the claim so it can be retried
      return fail(`Gateway refund failed: ${(err as Error).message}`);
    }
  }
  const { error } = await admin.from("refunds").update({ status: "processed", gateway_refund_id: gatewayRefundId, approver_id: r.approver_id ?? user.id }).eq("id", id);
  if (error) return fail(error.message);
  // The invoice is only "refunded" once processed refunds cover the whole payment; partial refunds keep it paid.
  const { data: done } = await admin.from("refunds").select("amount").eq("payment_id", pay.id).eq("status", "processed");
  const refundedTotal = (done ?? []).reduce((s, x) => s + Number(x.amount), 0);
  const full = refundedTotal >= Number(pay.amount);
  if (full) await admin.from("invoices").update({ status: "refunded" }).eq("id", pay.invoice_id);
  await admin.from("payments").update({ raw: { ...(pay.raw ?? {}), ledger: [...(((pay.raw ?? {}) as { ledger?: unknown[] }).ledger ?? []), { type: "refund", refund_id: id, amount: Number(r.amount), gateway_refund_id: gatewayRefundId, at: new Date().toISOString(), full }] } as Json }).eq("id", pay.id);
  await notifyUsers(admin, [r.student_id], "refund_processed", { amount: Number(r.amount).toLocaleString("en-IN") }, { titleOverride: "Refund processed", bodyOverride: `A refund of ₹${Number(r.amount).toLocaleString("en-IN")} has been processed (ref ${gatewayRefundId}). It will reflect in 5–7 working days.`, link: "/student/fees", channels: ["dashboard", "email", "sms"] });
  await audit("admin.refund.process", "refund", id, { gateway_refund_id: gatewayRefundId, via, amount: Number(r.amount) });
  revalidatePath("/admin/fees/refunds");
  return ok(`Refund processed via ${via} · ${gatewayRefundId}`);
}
