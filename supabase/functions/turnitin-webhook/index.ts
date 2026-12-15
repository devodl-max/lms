// turnitin-webhook: {submissionId, similarityScore, reportUrl} (single or array).
// Signature = HMAC-SHA256(raw body, TURNITIN_WEBHOOK_SECRET || "mock") in x-turnitin-signature.
import { json, preflight } from "../_shared/cors.ts";
import { jobContext } from "../_shared/db.ts";
import { applyTurnitinReport, verifyHmacSignature, webhookSecret, type TurnitinReportInput } from "../_shared/jobs/webhooks.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method === "GET") return json({ ok: true, webhook: "turnitin", method: "POST", signature_header: "x-turnitin-signature" });
  if (req.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);
  const ctx = jobContext("edge:turnitin-webhook");
  const raw = await req.text();
  const sig = req.headers.get("x-turnitin-signature") ?? req.headers.get("x-signature");
  if (!(await verifyHmacSignature(webhookSecret(ctx.env, "TURNITIN_WEBHOOK_SECRET"), raw, sig))) {
    return json({ ok: false, error: "invalid signature" }, 401);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "invalid JSON body" }, 400);
  }
  const reports: TurnitinReportInput[] = Array.isArray(body) ? (body as TurnitinReportInput[]) : [body as TurnitinReportInput];
  const results = [];
  for (const r of reports) results.push(await applyTurnitinReport(ctx, r));
  const allOk = results.every((r) => r.ok);
  return json({ ok: allOk, results }, results.length === 1 ? results[0].status : allOk ? 200 : 207);
});
