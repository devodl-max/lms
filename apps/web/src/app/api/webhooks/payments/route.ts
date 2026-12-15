import { handlePaymentsWebhook } from "@/lib/webhook-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Razorpay-style payment webhook. Header `x-razorpay-signature` = HMAC-SHA256(raw body, RAZORPAY_WEBHOOK_SECRET || "mock").
 * Marks the payment captured, the invoice paid, issues a receipt number, notifies the student and, for application
 * fees, moves the application to FEE_PAID and enrols the applicant.
 */
export async function POST(request: Request) {
  return handlePaymentsWebhook(request);
}

export async function GET() {
  return Response.json({ ok: true, webhook: "payments", method: "POST", signature_header: "x-razorpay-signature" });
}
