import { handleProctoringEvents } from "@/lib/webhook-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Proctoring vendor webhook: {sessionRef, type, severity, at, note?, meta?} (or an array / {events:[...]}).
 * Header `x-proctoring-signature` = HMAC-SHA256(raw body, PROCTORING_WEBHOOK_SECRET || "mock").
 */
export async function POST(request: Request) {
  return handleProctoringEvents(request, { verifySignature: true, actor: "webhook:proctoring" });
}

export async function GET() {
  return Response.json({ ok: true, webhook: "proctoring", method: "POST", signature_header: "x-proctoring-signature" });
}
