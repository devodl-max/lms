import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";

/**
 * Password links (forgot password, first-time welcome, admin reset) land here with a one-time token hash.
 * Verifying it signs the user in for this browser, then /reset-password lets them choose a new password.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = searchParams.get("next") ?? "/reset-password";
  if (!tokenHash || type !== "recovery") return NextResponse.redirect(`${origin}/forgot-password?error=expired`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  if (error || !data.user) return NextResponse.redirect(`${origin}/forgot-password?error=expired`);
  await logActivity("auth.password_link_opened", "auth", data.user.id, {}, { userId: data.user.id });
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/reset-password";
  return NextResponse.redirect(`${origin}${safeNext}`);
}
