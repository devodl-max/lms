import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Self-hosted CAPTCHA (proof of work, the approach of the open-source ALTCHA project): free, no third-party
 * account, no tracking. The browser must find the number behind a hash before it may submit; that takes a person
 * a moment but makes automated password guessing expensive. Challenges are signed, expire and work only once.
 */
const MAX = 30_000;
const TTL_MS = 10 * 60_000;
const secret = () => {
  const k = process.env.CAPTCHA_HMAC_KEY || process.env.APP_ENCRYPTION_KEY;
  if (!k) throw new Error("Set APP_ENCRYPTION_KEY (used to sign CAPTCHA challenges)");
  return createHash("sha256").update(`captcha:${k}`).digest();
};
const sign = (challenge: string, salt: string) => createHmac("sha256", secret()).update(`${challenge}.${salt}`).digest("hex");
const hash = (salt: string, n: number) => createHash("sha256").update(`${salt}${n}`).digest("hex");

export type CaptchaChallenge = { salt: string; challenge: string; signature: string; max: number };

export function createChallenge(now = Date.now()): CaptchaChallenge {
  const salt = `${randomBytes(12).toString("hex")}.${now + TTL_MS}.`;
  const challenge = hash(salt, randomInt(1, MAX));
  return { salt, challenge, signature: sign(challenge, salt), max: MAX };
}

/** Checks a solved challenge without marking it used. Returns the challenge id and its expiry, or null. */
export function checkSolution(token: string | null | undefined, now = Date.now()): { challenge: string; expires: number } | null {
  try {
    const p = JSON.parse(Buffer.from(token ?? "", "base64").toString("utf8")) as { salt: string; challenge: string; signature: string; number: number };
    if (typeof p.salt !== "string" || typeof p.challenge !== "string" || typeof p.signature !== "string" || !Number.isInteger(p.number)) return null;
    const a = Buffer.from(p.signature, "hex"), b = Buffer.from(sign(p.challenge, p.salt), "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const expires = Number(p.salt.split(".")[1]);
    if (!(expires > now)) return null;
    return hash(p.salt, p.number) === p.challenge ? { challenge: p.challenge, expires } : null;
  } catch {
    return null;
  }
}

/** Verifies a solution and uses it up; a replay of the same solution fails. */
export async function verifySolution(token: string | null | undefined): Promise<boolean> {
  const ok = checkSolution(token);
  if (!ok) return false;
  const admin = createAdminClient();
  const { error } = await admin.from("captcha_used").insert({ challenge: ok.challenge, expires_at: new Date(ok.expires).toISOString() });
  if (error) return false; // already used (unique key)
  if (Math.random() < 0.02) await admin.from("captcha_used").delete().lt("expires_at", new Date().toISOString());
  return true;
}
