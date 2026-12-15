// proctoring-webhook: vendor events {sessionRef, type, severity, at} (single, array or {events:[]}).
// Signature = HMAC-SHA256(raw body, PROCTORING_WEBHOOK_SECRET || "mock") in x-proctoring-signature.
import { json, preflight } from "../_shared/cors.ts";
import { jobContext } from "../_shared/db.ts";
import { applyProctoringEvent, verifyHmacSignature, webhookSecret, type ProctoringEventInput } from "../_shared/jobs/webhooks.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method === "GET") return json({ ok: true, webhook: "proctoring", method: "POST", signature_header: "x-proctoring-signature" });
  if (req.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);
  const ctx = jobContext("edge:proctoring-webhook");
  const raw = await req.text();
  const sig = req.headers.get("x-proctoring-signature") ?? req.headers.get("x-signature");
  if (!(await verifyHmacSignature(webhookSecret(ctx.env, "PROCTORING_WEBHOOK_SECRET"), raw, sig))) {
    return json({ ok: false, error: "invalid signature" }, 401);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "invalid JSON body" }, 400);
  }
  const events: ProctoringEventInput[] = Array.isArray(body)
    ? (body as ProctoringEventInput[])
    : Array.isArray((body as { events?: unknown })?.events)
      ? (body as { events: ProctoringEventInput[] }).events
      : [body as ProctoringEventInput];
  const results = [];
  for (const ev of events) results.push(await applyProctoringEvent(ctx, ev));
  const allOk = results.every((r) => r.ok);
  return json({ ok: allOk, results }, results.length === 1 ? results[0].status : allOk ? 200 : 207);
});
