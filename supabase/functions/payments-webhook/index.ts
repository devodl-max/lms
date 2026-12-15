// payments-webhook: Razorpay-style webhook. Signature = HMAC-SHA256(raw body, RAZORPAY_WEBHOOK_SECRET || "mock") in x-razorpay-signature.
import { json, preflight } from "../_shared/cors.ts";
import { jobContext } from "../_shared/db.ts";
import { withSend } from "../_shared/notify.ts";
import { applyPaymentEvent, parsePaymentEvent, verifyHmacSignature, webhookSecret } from "../_shared/jobs/webhooks.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method === "GET") return json({ ok: true, webhook: "payments", method: "POST", signature_header: "x-razorpay-signature" });
  if (req.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);
  const ctx = withSend(jobContext("edge:payments-webhook"));
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? req.headers.get("x-signature");
  if (!(await verifyHmacSignature(webhookSecret(ctx.env, "RAZORPAY_WEBHOOK_SECRET"), raw, sig))) {
    return json({ ok: false, error: "invalid signature" }, 401);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "invalid JSON body" }, 400);
  }
  const out = await applyPaymentEvent(ctx, parsePaymentEvent(parsed));
  return json(out, out.status);
});
