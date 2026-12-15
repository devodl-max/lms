import { apiError, apiJson } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/certificates/verify/{token}  (public - no API key)
 * Verifies the QR token printed on marksheets / certificates via `verify_certificate`.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const t = (token ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(t)) return apiError(400, "Invalid token", "bad_request");
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("verify_certificate", { p_token: t });
  if (error) return apiError(500, error.message, "internal");
  const result = (data ?? { valid: false }) as Record<string, unknown>;
  void admin.from("activity_logs").insert({ role: "anon", action: "certificate.verified", entity_type: "certificate", entity_id: t.slice(0, 8) + "...", meta: { valid: !!result.valid } }).then(() => undefined, () => undefined);
  return apiJson({ token: t, ...result, verified_at: new Date().toISOString() }, { status: result.valid ? 200 : 404 });
}
