"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/auth";
import { completeMockPayment, loadOrder } from "@/lib/fees-lite";
import { getStudentContext, notify } from "../../_lib/data";

/**
 * Mock checkout result. Runs the shared payment pipeline (webhook route first, inline fallback):
 * payment captured → invoice paid → receipt no RCPT/<year>/<seq> → activity log. For enrolment (non-admission)
 * invoices it also sends the templated `fee_paid` notification, which the admission flow already does itself.
 */
export async function completeCheckout(formData: FormData) {
  const { user } = await getStudentContext();
  const orderId = String(formData.get("order_id") ?? "");
  const outcome = String(formData.get("outcome") ?? "captured") === "failed" ? "failed" : "captured";
  if (!orderId) redirect("/student/fees");
  const before = await loadOrder(orderId);
  if (!before || before.payment.student_id !== user.id) redirect("/student/fees?error=notdue");
  const result = await completeMockPayment(orderId, outcome);
  if (outcome === "failed" || !result.ok) {
    await logActivity("fee.mock_checkout_failed", "payment", before.payment.id, { order_id: orderId });
    revalidatePath("/student/fees");
    redirect(`/student/fees/mock-checkout?order=${encodeURIComponent(orderId)}&failed=1`);
  }
  const after = await loadOrder(orderId);
  if (after && !after.application) {
    await notify(user.id, { type: "fee_paid", title: `Payment received – receipt ${after.payment.receipt_no ?? ""}`, body: `We received ₹${after.payment.amount}. Receipt ${after.payment.receipt_no ?? ""} is available on your fees page.`, link: `/api/receipts/${after.payment.id}`, template: true, payload: { name: user.full_name, amount: String(after.payment.amount), receipt: after.payment.receipt_no ?? "", receipt_no: after.payment.receipt_no ?? "" } });
  }
  await logActivity("fee.mock_checkout_success", "payment", before.payment.id, { order_id: orderId, receipt_no: after?.payment.receipt_no });
  revalidatePath("/student/fees");
  redirect("/student/fees?paid=1");
}
