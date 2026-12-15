import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { getBranding } from "@/lib/branding";

/** Keep only the newest N sessions of this user (platform setting session_limits.max_sessions). Never throws. */
export async function enforceSessionLimit(userId: string | null | undefined) {
  if (!userId) return;
  try {
    const { limits } = await getBranding();
    await createAdminClient().rpc("prune_user_sessions", { p_user_id: userId, p_keep: limits.maxSessions });
  } catch {
    /* sign-in must not fail because of housekeeping */
  }
}
