import { apiHandler, requireApiKey } from "@/lib/api-auth";
import { handleProctoringEvents } from "@/lib/webhook-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/proctoring/events  (scope proctoring:webhook)
 * Body: {sessionRef, type, severity, at?, note?, meta?} or an array of them. Appends flags to the proctoring session
 * and the exam attempt. Same as /api/webhooks/proctoring but authenticated with an API key instead of an HMAC signature.
 */
export const POST = apiHandler(async (request) => {
  const key = await requireApiKey(request, "proctoring:webhook");
  return handleProctoringEvents(request, { verifySignature: false, actor: `api-key:${key.name}` });
});
