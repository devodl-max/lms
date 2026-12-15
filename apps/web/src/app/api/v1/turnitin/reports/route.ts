import { apiHandler, requireApiKey } from "@/lib/api-auth";
import { handleTurnitinReports } from "@/lib/webhook-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/turnitin/reports  (scope turnitin:webhook)
 * Body: {submissionId, similarityScore, reportUrl?} or an array. Updates submissions.similarity_score / similarity_report_url.
 */
export const POST = apiHandler(async (request) => {
  const key = await requireApiKey(request, "turnitin:webhook");
  return handleTurnitinReports(request, { verifySignature: false, actor: `api-key:${key.name}` });
});
