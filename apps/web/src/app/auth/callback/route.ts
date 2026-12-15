import { NextResponse, type NextRequest } from "next/server";
import { enforceSessionLimit } from "@/lib/session-limit";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { isStudentDomain, logActivity } from "@/lib/auth";

/** OAuth / magic-link callback: exchanges the code for a session and enforces the student Google domain. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/me";
  if (!code) return NextResponse.redirect(`${origin}/login?error=google`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return NextResponse.redirect(`${origin}/login?error=google`);
  await enforceSessionLimit(data.user.id);

  const provider = data.user.app_metadata?.provider;
  if (provider === "google" && !isStudentDomain(data.user.email)) {
    // Google is reserved for students on the university domain; staff must use password + MFA.
    const { data: profile } = await supabase.from("profiles").select("roles").eq("id", data.user.id).maybeSingle();
    const staff = profile?.roles?.some((r) => ["faculty", "admin", "super_admin", "mentor", "evaluator", "proctor"].includes(r));
    if (!staff) {
      await supabase.auth.signOut();
      return NextResponse.redirect(`${origin}/login?error=domain`);
    }
  }
  await createAdminClient().from("profiles").update({ last_login_at: new Date().toISOString(), identity_provider: provider ?? "email" }).eq("id", data.user.id);
  await logActivity("login", "auth", data.user.id, { method: provider ?? "email_otp" });
  return NextResponse.redirect(`${origin}${next.startsWith("/") ? next : "/me"}`);
}
