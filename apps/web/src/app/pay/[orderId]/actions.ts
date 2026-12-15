"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { completeMockPayment as runMockPayment, loadOrder } from "@/lib/fees-lite";
import { canViewTracking } from "@/lib/apply";
import { logActivity } from "@/lib/auth";

async function guard(formData: FormData) {
  const orderId = z.string().trim().min(6).max(80).parse(formData.get("orderId"));
  const view = await loadOrder(orderId);
  if (!view) redirect("/apply/status?error=nomatch");
  if (view.application && !(await canViewTracking(view.application.tracking_id, view.application))) redirect(`/apply/status?error=verify&tid=${encodeURIComponent(view.application.tracking_id)}`);
  return { orderId, view };
}

/** Mock checkout "Pay" button: delivers the webhook (or runs the pipeline inline) and shows the receipt. */
export async function completeMockPayment(formData: FormData) {
  const { orderId } = await guard(formData);
  await logActivity("fee.mock_checkout", "payment", orderId, { outcome: "success" }, { system: true });
  const r = await runMockPayment(orderId, "captured");
  if (!r.ok) redirect(`/pay/${orderId}?failed=${encodeURIComponent(r.error)}`);
  redirect(`/pay/${orderId}?done=1`);
}

/** Mock checkout "Fail" button. */
export async function failMockPayment(formData: FormData) {
  const { orderId } = await guard(formData);
  await logActivity("fee.mock_checkout", "payment", orderId, { outcome: "failed" }, { system: true });
  await runMockPayment(orderId, "failed");
  redirect(`/pay/${orderId}?failed=Payment%20was%20declined%20(mock).`);
}
