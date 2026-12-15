import { handleTurnitinReports } from "@/lib/webhook-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Turnitin similarity-report webhook: {submissionId, similarityScore, reportUrl} (or an array).
 * Header `x-turnitin-signature` = HMAC-SHA256(raw body, TURNITIN_WEBHOOK_SECRET || "mock").
 */
export async function POST(request: Request) {
  return handleTurnitinReports(request, { verifySignature: true, actor: "webhook:turnitin" });
}

export async function GET() {
  return Response.json({ ok: true, webhook: "turnitin", method: "POST", signature_header: "x-turnitin-signature" });
}
