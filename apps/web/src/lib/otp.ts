import "server-only";
import { randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { getAdapters } from "@/lib/adapters-safe";

export type OtpChannel = "email" | "sms";
const TTL_MINUTES = 10;
/** Wrong guesses allowed per code before it is locked. */
export const MAX_ATTEMPTS = 5;
/** Minimum seconds between two codes to the same target, and maximum codes per hour. */
export const RESEND_SECONDS = 30;
export const MAX_PER_HOUR = 5;

export class OtpError extends Error {}

/** Generate a 6-digit code, store it in `otp_codes` and send it. Throttled per target to stop SMS/email spam. */
export async function issueOtp(target: string, channel: OtpChannel, purpose = "verify", label = "SSU Online") {
  const admin = createAdminClient();
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { data: recent } = await admin.from("otp_codes").select("created_at").eq("target", target).eq("purpose", purpose).gte("created_at", hourAgo).order("created_at", { ascending: false });
  const last = recent?.[0]?.created_at ? new Date(recent[0].created_at).getTime() : 0;
  const wait = Math.ceil((last + RESEND_SECONDS * 1000 - Date.now()) / 1000);
  if (wait > 0) throw new OtpError(`Please wait ${wait} seconds before requesting another code.`);
  if ((recent?.length ?? 0) >= MAX_PER_HOUR) throw new OtpError("Too many codes requested. Try again in an hour or contact the helpdesk.");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expires_at = new Date(Date.now() + TTL_MINUTES * 60_000).toISOString();
  // invalidate older codes for the same target + purpose
  await admin.from("otp_codes").update({ consumed_at: new Date().toISOString() }).eq("target", target).eq("purpose", purpose).is("consumed_at", null);
  const { error } = await admin.from("otp_codes").insert({ target, channel, code, purpose, expires_at });
  if (error) throw new Error(error.message);
  const adapters = await getAdapters();
  const text = `${label}: your verification code is ${code}. It expires in ${TTL_MINUTES} minutes. Do not share it.`;
  if (channel === "email") await adapters.email.send({ to: target, subject: `${label} verification code: ${code}`, text });
  else await adapters.sms.send({ to: target, text });
  return { expiresAt: expires_at };
}

export type OtpCheck = { ok: true } | { ok: false; reason: "invalid" | "expired" | "locked"; attemptsLeft?: number };

/**
 * Verify and consume a code. Each wrong guess counts against the active code for this target;
 * after MAX_ATTEMPTS the code is consumed and a new one must be requested.
 */
export async function checkOtpCode(target: string, channel: OtpChannel, code: string, purpose = "verify"): Promise<OtpCheck> {
  const admin = createAdminClient();
  const { data: active } = await admin
    .from("otp_codes")
    .select("id, code, expires_at, attempts")
    .eq("target", target)
    .eq("channel", channel)
    .eq("purpose", purpose)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!active) return { ok: false, reason: "expired" };
  if (new Date(active.expires_at).getTime() < Date.now()) return { ok: false, reason: "expired" };
  if (active.code === code.trim()) {
    await admin.from("otp_codes").update({ consumed_at: new Date().toISOString() }).eq("id", active.id);
    return { ok: true };
  }
  const attempts = (active.attempts ?? 0) + 1;
  const locked = attempts >= MAX_ATTEMPTS;
  await admin.from("otp_codes").update({ attempts, ...(locked ? { consumed_at: new Date().toISOString() } : {}) }).eq("id", active.id);
  return locked ? { ok: false, reason: "locked" } : { ok: false, reason: "invalid", attemptsLeft: MAX_ATTEMPTS - attempts };
}

/** Backwards-compatible boolean form. */
export async function verifyOtpCode(target: string, channel: OtpChannel, code: string, purpose = "verify") {
  return (await checkOtpCode(target, channel, code, purpose)).ok;
}

/** Human message for a failed check. */
export function otpMessage(r: Exclude<OtpCheck, { ok: true }>) {
  if (r.reason === "locked") return "Too many wrong attempts. Request a new code.";
  if (r.reason === "expired") return "That code has expired. Request a new code.";
  return `That code is not correct. ${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? "" : "s"} left.`;
}
