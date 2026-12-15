import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { getAdapters } from "@/lib/adapters-safe";

/** Password rule for every self-chosen password: at least 8 characters with a letter and a digit. */
export const newPasswordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Za-z]/, "Include at least one letter")
  .regex(/\d/, "Include at least one digit");

export function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100").replace(/\/$/, "");
}

/**
 * One-time password link for `email`. The link opens /auth/confirm, which verifies the token (valid 1 hour), signs the
 * user in and lands on /reset-password. Built from the hashed token so it works with any email adapter, not only
 * Supabase's own mailer. Returns null when no such auth user exists.
 */
export async function passwordLink(email: string): Promise<string | null> {
  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "recovery", email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) return null;
  return `${appBaseUrl()}/auth/confirm?token_hash=${encodeURIComponent(hash)}&type=recovery&next=/reset-password`;
}

const COPY = {
  reset: {
    subject: "Reset your SSU Online password",
    lead: "We received a request to reset the password for your SSU Online account.",
    action: "Choose a new password",
    tail: "If you did not ask for this, ignore this email; your password stays the same.",
  },
  welcome: {
    subject: "Welcome to SSU Online: set your password",
    lead: "Your SSU Online learning account is ready. Your login ID is this email address.",
    action: "Set your password",
    tail: "After setting it, sign in at the Student tab of the login page.",
  },
  admin: {
    subject: "Reset your SSU Online password",
    lead: "An administrator started a password reset for your SSU Online account.",
    action: "Choose a new password",
    tail: "If you did not expect this, contact the helpdesk.",
  },
} as const;

/** Email a password link (reset, first-time welcome, or admin-initiated). Returns the link, or null if no user. */
export async function sendPasswordEmail(email: string, kind: keyof typeof COPY, name?: string | null): Promise<string | null> {
  const link = await passwordLink(email);
  if (!link) return null;
  const c = COPY[kind];
  const hello = name ? `Dear ${name},` : "Hello,";
  const text = `${hello}\n\n${c.lead}\n\n${c.action} (link valid for 1 hour):\n${link}\n\n${c.tail}\n\nSri Sri University · Online & Distance Learning`;
  const html = `<p>${hello}</p><p>${c.lead}</p><p><a href="${link}">${c.action}</a> (valid for 1 hour)</p><p>${c.tail}</p><p>Sri Sri University · Online &amp; Distance Learning</p>`;
  try {
    const adapters = await getAdapters();
    await adapters.email.send({ to: email, subject: c.subject, text, html });
  } catch (e) {
    console.warn("[password] email failed", (e as Error).message);
  }
  return link;
}
