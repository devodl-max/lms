"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { issueOtp, checkOtpCode, otpMessage, OtpError } from "@/lib/otp";
import { STATUS_COOKIE_PREFIX, TRACKING_COOKIE, applyCookieOpts } from "@/lib/apply";
const idSchema = z.string().trim().toUpperCase().regex(/^SSU-\d{2}-[A-Z0-9]{8}$/);

/** Step 1: tracking id + email → email OTP. */
export async function requestResumeOtp(formData: FormData) {
  const parsed = z.object({ trackingId: idSchema, email: z.string().trim().email().transform((s) => s.toLowerCase()) }).safeParse({ trackingId: formData.get("trackingId"), email: formData.get("email") });
  if (!parsed.success) redirect("/apply/resume?error=format");
  const { trackingId, email } = parsed.data;
  const { data: app } = await createAdminClient().from("applications").select("id, email, status, programs(code)").eq("tracking_id", trackingId).maybeSingle();
  // This browser already holds the draft: reopen it directly, no code needed.
  if (app && app.status === "DRAFT" && (await cookies()).get(TRACKING_COOKIE)?.value === trackingId) redirect(`/apply/${(app.programs as { code: string } | null)?.code ?? ""}`);
  if (!app || !app.email || app.email.toLowerCase() !== email) redirect(`/apply/resume?error=nomatch&tid=${encodeURIComponent(trackingId)}`);
  try {
    await issueOtp(email, "email", "resume", "SSU Admissions");
  } catch (e) {
    if (e instanceof OtpError) redirect(`/apply/resume?error=throttle&msg=${encodeURIComponent(e.message)}&tid=${encodeURIComponent(trackingId)}`);
    throw e;
  }
  await logActivity("application.resume_otp", "application", app.id, {}, { system: true });
  redirect(`/apply/resume?sent=1&tid=${encodeURIComponent(trackingId)}&email=${encodeURIComponent(email)}`);
}

/** Step 2: verify the code → set the draft cookie → reopen the wizard (or the tracker if already submitted). */
export async function confirmResume(formData: FormData) {
  const parsed = z.object({ trackingId: idSchema, email: z.string().trim().email().transform((s) => s.toLowerCase()), code: z.string().trim().regex(/^\d{6}$/) }).safeParse({ trackingId: formData.get("trackingId"), email: formData.get("email"), code: formData.get("code") });
  if (!parsed.success) redirect(`/apply/resume?error=code&sent=1&tid=${encodeURIComponent(String(formData.get("trackingId") ?? ""))}&email=${encodeURIComponent(String(formData.get("email") ?? ""))}`);
  const { trackingId, email, code } = parsed.data;
  const check = await checkOtpCode(email, "email", code, "resume");
  if (!check.ok) redirect(`/apply/resume?error=code&msg=${encodeURIComponent(otpMessage(check))}&sent=${check.reason === "invalid" ? 1 : 0}&tid=${encodeURIComponent(trackingId)}&email=${encodeURIComponent(email)}`);
  const admin = createAdminClient();
  const { data: app } = await admin.from("applications").select("id, status, programs(code)").eq("tracking_id", trackingId).maybeSingle();
  if (!app) redirect("/apply/resume?error=nomatch");
  const jar = await cookies();
  const opts = await applyCookieOpts();
  jar.set(STATUS_COOKIE_PREFIX + trackingId, "1", opts);
  await logActivity("application.resumed", "application", app.id, { status: app.status }, { system: true });
  if (app.status !== "DRAFT") redirect(`/apply/status/${trackingId}`);
  jar.set(TRACKING_COOKIE, trackingId, opts);
  const code2 = (app.programs as { code: string } | null)?.code ?? "";
  redirect(`/apply/${code2}`);
}
