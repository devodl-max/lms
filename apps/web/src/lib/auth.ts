import "server-only";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient, createAdminClient, getSessionUser, type SessionUser } from "@/lib/supabase/server";
import type { Database } from "@/lib/db/types";

export type Role = Database["public"]["Enums"]["user_role"];

/** Require a signed-in user with one of the roles. Redirects to /login or /me otherwise. */
export async function requireRole(roles: Role | Role[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const wanted = Array.isArray(roles) ? roles : [roles];
  const ok = user.roles.some((r) => wanted.includes(r) || r === "super_admin");
  if (!ok) redirect("/me?denied=1");
  return user;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export function hasRole(user: SessionUser | null, roles: Role | Role[]) {
  if (!user) return false;
  const wanted = Array.isArray(roles) ? roles : [roles];
  return user.roles.some((r) => wanted.includes(r) || r === "super_admin");
}

/** Request metadata for audit logging. */
export async function requestMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "0.0.0.0",
    ua: h.get("user-agent") ?? "",
    fp: h.get("x-device-fingerprint") ?? "",
  };
}

/** Write an activity log row (works for signed-in users via RLS, or system via admin client). */
export async function logActivity(action: string, entityType?: string, entityId?: string, meta: Record<string, unknown> = {}, opts?: { userId?: string; system?: boolean }) {
  const { ip, ua, fp } = await requestMeta();
  try {
    if (opts?.system || opts?.userId) {
      const admin = createAdminClient();
      await admin.from("activity_logs").insert({ user_id: opts.userId ?? null, role: "system", action, entity_type: entityType ?? null, entity_id: entityId ?? null, meta: meta as never, ip, user_agent: ua, device_fingerprint: fp });
    } else {
      const supabase = await createClient();
      await supabase.rpc("log_activity", { p_action: action, p_entity_type: entityType, p_entity_id: entityId, p_meta: meta as never, p_ip: ip, p_ua: ua, p_fp: fp });
    }
  } catch {
    /* logging must never break the flow */
  }
}

/**
 * CAPTCHA verification: Cloudflare Turnstile or hCaptcha when their keys are configured, otherwise the built-in
 * proof-of-work check (lib/captcha.ts). There is no bypass or mock mode.
 */
export async function verifyCaptcha(token: string | null | undefined): Promise<boolean> {
  const provider = process.env.NEXT_PUBLIC_CAPTCHA_PROVIDER;
  const secret = process.env.CAPTCHA_SECRET_KEY;
  if (!process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY || (provider !== "turnstile" && provider !== "hcaptcha")) return (await import("@/lib/captcha")).verifySolution(token);
  if (!secret) return false;
  try {
    const url = provider === "turnstile" ? "https://challenges.cloudflare.com/turnstile/v0/siteverify" : "https://hcaptcha.com/siteverify";
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ secret, response: token ?? "" }) });
    return !!((await res.json()) as { success: boolean }).success;
  } catch {
    return false;
  }
}

/** Student Google sign-in must use the university domain. */
export function isStudentDomain(email?: string | null) {
  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN ?? "srisriuniversity.edu.in";
  return !!email && email.toLowerCase().endsWith("@" + domain);
}
