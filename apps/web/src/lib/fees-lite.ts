import "server-only";
import { completeEnrolment } from "@/lib/enrolment";
import { nextReceiptNo as nextReceiptNoFromDb } from "@/lib/numbering";
import { createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getAdapters, signMockWebhook } from "@/lib/adapters-safe";
import { ensureApplicantUser, loadTracker, notify } from "@/lib/apply";
import type { Json, Tables } from "@/lib/db/types";

/**
 * Admission-fee flow used by the public tracker, the applicant portal and the mock checkout page.
 * (The student fee ledger / refunds live in /student and /admin, built by other agents.)
 */

export type OrderView = {
  payment: Tables<"payments">;
  invoice: Tables<"invoices">;
  application: Pick<Tables<"applications">, "id" | "tracking_id" | "applicant" | "email" | "mobile" | "status" | "user_id"> | null;
  program: Pick<Tables<"programs">, "code" | "name"> | null;
  enrolment: Pick<Tables<"enrolments">, "id" | "enrolment_id"> | null;
};

export async function loadOrder(orderId: string): Promise<OrderView | null> {
  const admin = createAdminClient();
  const { data: payment } = await admin.from("payments").select("*").eq("order_id", orderId).maybeSingle();
  if (!payment) return null;
  const { data: invoice } = await admin.from("invoices").select("*").eq("id", payment.invoice_id).single();
  if (!invoice) return null;
  let application: OrderView["application"] = null, program: OrderView["program"] = null, enrolment: OrderView["enrolment"] = null;
  if (invoice.application_id) {
    const { data: a } = await admin.from("applications").select("id, tracking_id, applicant, email, mobile, status, user_id, programs(code, name)").eq("id", invoice.application_id).maybeSingle();
    if (a) {
      const { programs, ...rest } = a as typeof a & { programs: { code: string; name: string } | null };
      application = rest;
      program = programs;
      const { data: e } = await admin.from("enrolments").select("id, enrolment_id").eq("application_id", a.id).maybeSingle();
      enrolment = e ?? null;
    }
  }
  return { payment, invoice, application, program, enrolment };
}

/** Create (or reuse) the admission invoice for a SHORTLISTED application and open a gateway order. */
export async function createFeeOrder(trackingId: string): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
  const t = await loadTracker(trackingId);
  if (!t) return { ok: false, error: "Application not found." };
  const { application: a, fee, program } = t;
  if (a.status !== "SHORTLISTED") return { ok: false, error: "Fee payment opens once your application is shortlisted." };
  if (!fee) return { ok: false, error: "Fee structure is not configured for this programme yet. Please contact the OL Cell." };
  const admin = createAdminClient();
  const applicant = (a.applicant ?? {}) as { full_name?: string };
  const userId = a.user_id ?? (a.email ? await ensureApplicantUser(a.email, applicant.full_name ?? "", a.mobile) : null);
  if (!userId) return { ok: false, error: "Could not link your account. Please contact support." };
  if (!a.user_id) await admin.from("applications").update({ user_id: userId }).eq("id", a.id);

  let invoice = t.invoice;
  if (invoice && invoice.status === "paid") return { ok: false, error: "This fee is already paid." };
  if (!invoice) {
    const invoice_no = `INV-${new Date().getFullYear()}-${a.tracking_id.replace(/^SSU-\d+-/, "")}`;
    const { data, error } = await admin
      .from("invoices")
      .insert({ student_id: userId, application_id: a.id, invoice_no, description: `${program.code} admission fee · ${fee.label}`, line_items: fee.lines as unknown as Json, amount: fee.amount, due_at: new Date(Date.now() + fee.dueDays * 86_400_000).toISOString(), status: "due" })
      .select("*")
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? "Could not create the invoice." };
    invoice = data;
  }
  // Reuse an open order if one exists
  const { data: open } = await admin.from("payments").select("order_id").eq("invoice_id", invoice.id).eq("status", "created").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (open?.order_id) return { ok: true, orderId: open.order_id };

  const adapters = await getAdapters();
  let order;
  try {
    order = await adapters.payment.createOrder({ invoiceId: invoice.id, amount: Number(invoice.amount), currency: fee.currency, studentId: userId, notes: { tracking_id: a.tracking_id, program: program.code } });
  } catch (e) {
    return { ok: false, error: "Payment gateway unavailable: " + (e as Error).message };
  }
  const { error: pErr } = await admin.from("payments").insert({ invoice_id: invoice.id, student_id: userId, gateway: order.gateway, order_id: order.orderId, amount: Number(invoice.amount), status: "created", raw: { checkout: order.checkout } as unknown as Json });
  if (pErr) return { ok: false, error: pErr.message };
  await logActivity("fee.order_created", "invoice", invoice.id, { order_id: order.orderId, amount: invoice.amount }, { userId });
  return { ok: true, orderId: order.orderId };
}

/** Receipt numbers come from the database sequence (see src/lib/numbering.ts). */
async function nextReceiptNo() {
  return nextReceiptNoFromDb(createAdminClient());
}

/**
 * Mark a payment captured/failed and run the post-payment pipeline:
 * invoice paid → receipt no → application FEE_PAID → enrol_from_application → welcome notification.
 * Idempotent: a captured payment is not processed twice.
 */
export async function finalizePayment(orderId: string, gatewayPaymentId: string, status: "captured" | "failed"): Promise<{ ok: true; enrolmentId?: string; paymentId: string } | { ok: false; error: string }> {
  const admin = createAdminClient();
  const view = await loadOrder(orderId);
  if (!view) return { ok: false, error: "Order not found." };
  const { payment, invoice, application, program } = view;
  if (payment.status === "captured") return { ok: true, paymentId: payment.id, enrolmentId: view.enrolment?.enrolment_id };

  if (status === "failed") {
    await admin.from("payments").update({ status: "failed", payment_id: gatewayPaymentId }).eq("id", payment.id);
    await logActivity("fee.payment_failed", "payment", payment.id, { order_id: orderId }, { userId: payment.student_id });
    return { ok: false, error: "Payment failed. You can try again from your application tracker." };
  }

  const receipt_no = await nextReceiptNo();
  await admin.from("payments").update({ status: "captured", payment_id: gatewayPaymentId, receipt_no }).eq("id", payment.id);
  await admin.from("invoices").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", invoice.id);
  await logActivity("fee.payment_captured", "payment", payment.id, { order_id: orderId, receipt_no, amount: payment.amount }, { userId: payment.student_id });

  let enrolmentId: string | undefined;
  let enrUuid: string | undefined;
  if (application && application.status === "SHORTLISTED") {
    await admin.rpc("transition_application", { p_application_id: application.id, p_to: "FEE_PAID", p_reason: `Fee paid, receipt ${receipt_no}`, p_actor: payment.student_id });
    const { data: enrId, error } = await admin.rpc("enrol_from_application", { p_application_id: application.id, p_actor: payment.student_id });
    if (!error && enrId) {
      enrUuid = enrId as string;
      const { data: e } = await admin.from("enrolments").select("enrolment_id").eq("id", enrId).single();
      enrolmentId = e?.enrolment_id;
    }
    const applicant = (application.applicant ?? {}) as { full_name?: string };
    await notify({
      userId: payment.student_id,
      email: application.email,
      mobile: application.mobile,
      templateKey: "fee_paid",
      title: "Fee received",
      body: `We received ${invoice.amount} for ${program?.name ?? "your programme"}. Receipt ${receipt_no}.`,
      link: `/api/receipts/${payment.id}`,
      vars: { name: applicant.full_name ?? "", amount: String(invoice.amount), receipt_no, program: program?.name ?? "" },
    });
    // Workspace account, welcome with sign-in steps, mentor introduction (idempotent).
    if (enrUuid) await completeEnrolment(enrUuid);
  }
  return { ok: true, paymentId: payment.id, enrolmentId };
}

/** Try the real webhook route first (another agent owns it); fall back to the inline pipeline. */
export async function completeMockPayment(orderId: string, status: "captured" | "failed") {
  const view = await loadOrder(orderId);
  if (!view) return { ok: false as const, error: "Order not found." };
  const gatewayPaymentId = `pay_mock_${Date.now()}`;
  const body = JSON.stringify({ event: status === "failed" ? "payment.failed" : "payment.captured", payload: { payment: { entity: { id: gatewayPaymentId, order_id: orderId, amount: Math.round(Number(view.payment.amount) * 100), currency: "INR", status } } } });
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  try {
    const sig = signMockWebhook(body);
    const res = await fetch(`${base}/api/webhooks/payments`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sig, "x-webhook-signature": sig }, body, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const after = await loadOrder(orderId);
      if (after && (after.payment.status === "captured" || (status === "failed" && after.payment.status === "failed"))) {
        return status === "captured" ? { ok: true as const, paymentId: after.payment.id, enrolmentId: after.enrolment?.enrolment_id } : { ok: false as const, error: "Payment failed. You can try again from your application tracker." };
      }
    }
  } catch {
    /* webhook route missing or unreachable → inline */
  }
  return finalizePayment(orderId, gatewayPaymentId, status);
}
