"use server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCaptcha, logActivity } from "@/lib/auth";
import { sendPasswordEmail } from "@/lib/password";

export type ForgotState = { done?: boolean; error?: string };

const schema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email"), captcha: z.string().min(1, "Please complete the CAPTCHA") });

/** Same answer whether or not the account exists (no account enumeration); at most 3 links per email per 15 minutes. */
export async function requestPasswordReset(_prev: ForgotState, formData: FormData): Promise<ForgotState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { email, captcha } = parsed.data;
  if (!(await verifyCaptcha(captcha))) return { error: "CAPTCHA verification failed" };

  const admin = createAdminClient();
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { count } = await admin.from("activity_logs").select("id", { count: "exact", head: true }).eq("action", "auth.password_reset_requested").eq("entity_id", email).gte("created_at", since);
  if ((count ?? 0) >= 3) return { done: true }; // silently throttled: the generic message still shows
  await logActivity("auth.password_reset_requested", "auth", email, {}, { system: true });

  const { data: profile } = await admin.from("profiles").select("full_name, is_active").eq("email", email).maybeSingle();
  if (profile?.is_active) await sendPasswordEmail(email, "reset", profile.full_name);
  return { done: true };
}
