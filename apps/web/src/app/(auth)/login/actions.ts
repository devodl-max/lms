"use server";
import { redirect } from "next/navigation";
import { enforceSessionLimit } from "@/lib/session-limit";
import { z } from "zod";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { verifyCaptcha, logActivity, isStudentDomain } from "@/lib/auth";
import { admissionsEnabled } from "@/lib/features";

const schema = z.object({ email: z.string().trim().min(3, "Enter your email or roll number").max(254), password: z.string().min(6), captcha: z.string().min(1, "Please complete the CAPTCHA"), next: z.string().optional() });

export type LoginState = { error?: string; mfa?: boolean; factorId?: string; challengeId?: string };

/** Roll number → the student's login email (case-insensitive). Only letters, digits, "-" and "/" are accepted. */
async function emailForRollNo(roll: string): Promise<string | null> {
  if (!/^[A-Za-z0-9/-]{4,40}$/.test(roll)) return null;
  const db = createAdminClient();
  const { data } = await db.from("enrolments").select("student:profiles!enrolments_student_id_fkey(email)").ilike("enrolment_id", roll).limit(1).maybeSingle();
  return (data?.student as { email?: string | null } | null)?.email ?? null;
}

export async function passwordLogin(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { password, captcha, next } = parsed.data;
  if (!(await verifyCaptcha(captcha))) return { error: "CAPTCHA verification failed" };
  // Students may sign in with their university roll number (stored as the enrolment id) instead of an email.
  const email = parsed.data.email.includes("@") ? parsed.data.email : await emailForRollNo(parsed.data.email);
  if (!email) {
    await logActivity("login.failed", "auth", parsed.data.email, { reason: "unknown roll number" }, { system: true });
    return { error: "Incorrect login ID or password" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) await enforceSessionLimit(data.user?.id);
  if (error) {
    // Recorded in the audit trail and the server log; a rate limit is not a wrong password, so say so.
    console.warn("[login] failed", email, error.status, error.code, error.message);
    await logActivity("login.failed", "auth", email, { reason: error.message, code: error.code, status: error.status }, { system: true });
    if (error.status === 429 || /rate limit/i.test(error.message)) return { error: "Too many sign-in attempts from this network. Please wait a minute and try again." };
    if (!error.status || error.status >= 500 || error.name === "AuthRetryableFetchError") return { error: "We could not reach the sign-in service. Check your connection and try again." };
    return { error: "Incorrect login ID or password" };
  }

  // Mandatory TOTP MFA for staff: if enrolled, challenge; if not enrolled, /me/security enforces enrolment.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp?.find((f) => f.status === "verified");
  if (totp) {
    const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId: totp.id });
    if (cErr) return { error: cErr.message };
    return { mfa: true, factorId: totp.id, challengeId: challenge.id };
  }
  await supabase.from("profiles").update({ last_login_at: new Date().toISOString() }).eq("id", data.user.id);
  await logActivity("login", "auth", data.user.id, { method: "password" });
  redirect(next && next.startsWith("/") ? next : "/me");
}

const mfaSchema = z.object({ factorId: z.string(), challengeId: z.string(), code: z.string().length(6), next: z.string().optional() });

export async function verifyMfa(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = mfaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter the 6-digit code", mfa: true, factorId: String(formData.get("factorId")), challengeId: String(formData.get("challengeId")) };
  const { factorId, challengeId, code, next } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.verify({ factorId, challengeId, code });
  if (error) return { error: "Invalid code, try again", mfa: true, factorId, challengeId };
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    await supabase.from("profiles").update({ last_login_at: new Date().toISOString(), mfa_enrolled: true }).eq("id", user.id);
    await logActivity("login", "auth", user.id, { method: "password+totp" });
  }
  redirect(next && next.startsWith("/") ? next : "/me");
}

export async function googleLogin(formData: FormData) {
  const captcha = String(formData.get("captcha") ?? "");
  const next = String(formData.get("next") ?? "/me");
  if (!(await verifyCaptcha(captcha))) redirect("/login?error=captcha");
  const supabase = await createClient();
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      queryParams: { hd: process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN ?? "srisriuniversity.edu.in", prompt: "select_account" },
    },
  });
  if (error || !data.url) redirect("/login?error=google");
  redirect(data.url);
}

export async function emailOtpLogin(formData: FormData) {
  // Self-service OTP sign-up exists only for the (archived) admission module.
  if (!admissionsEnabled()) redirect("/login");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const captcha = String(formData.get("captcha") ?? "");
  if (!email || !(await verifyCaptcha(captcha))) redirect("/login?error=captcha&tab=applicant");
  const supabase = await createClient();
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/auth/callback?next=/me`, shouldCreateUser: true } });
  if (error) redirect("/login?error=otp&tab=applicant");
  redirect(`/login?sent=1&tab=applicant&email=${encodeURIComponent(email)}`);
}

export async function verifyEmailOtp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const token = String(formData.get("token") ?? "").trim();
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) redirect(`/login?error=otp_invalid&tab=applicant&email=${encodeURIComponent(email)}&sent=1`);
  if (!isStudentDomain(email)) {
    // applicants land on their application status
  }
  await enforceSessionLimit((await supabase.auth.getUser()).data.user?.id);
  redirect("/me");
}
