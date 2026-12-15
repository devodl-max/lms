import { createHash, randomBytes } from "node:crypto";
import { appUrl, fetchJson, optionalEnv, requireEnv } from "../env";
import type { ConfirmOtpInput, ConfirmOtpResult, IdentityAdapter, KycProfile, StartVerificationInput, StartVerificationResult } from "./types";

/**
 * DigiLocker (MeriPehchaan) OAuth2 flow. The user consents on DigiLocker, which sends an OTP to
 * the Aadhaar-linked mobile. We never see the Aadhaar number; we only fetch the eAadhaar XML's
 * name/DOB to compare, then store an opaque token.
 *
 * Flow: startVerification -> redirectUrl (consent page, state=verificationRef)
 *       callback hits /api/apply/digilocker/callback?code=...&state=... which calls confirmOtp({verificationRef, otp: code})
 *       -> token + eAadhaar XML (name, DOB, gender, address) -> KycProfile returned to prefill the application.
 * The eAadhaar XML carries only a masked UID; it is parsed in memory and never stored.
 * Stateless: the PKCE verifier and redirect URI travel in `state`, which the app keeps in a server-side table
 * (identity_sessions) — never in this process's memory, so start and callback may run on different instances.
 */

function cfg() {
  return {
    base: optionalEnv("DIGILOCKER_BASE_URL", "https://api.digitallocker.gov.in/public/oauth2/1"),
    clientId: requireEnv("DIGILOCKER_CLIENT_ID"),
    clientSecret: requireEnv("DIGILOCKER_CLIENT_SECRET"),
    redirectUri: optionalEnv("DIGILOCKER_REDIRECT_URI", `${appUrl()}/api/apply/digilocker/callback`),
  };
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function normaliseName(n: string): string {
  return n.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
}

/** DDMMYYYY / DD-MM-YYYY / YYYY-MM-DD -> YYYY-MM-DD. */
function isoDob(d?: string): string {
  if (!d) return "";
  const t = d.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{2})[-/]?(\d{2})[-/]?(\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}
const genderOf = (g?: string): KycProfile["gender"] => (/^f/i.test(g ?? "") ? "female" : /^m/i.test(g ?? "") ? "male" : "other");
const attr = (xml: string, tag: string, name: string) => new RegExp(`<${tag}\\b[^>]*\\b${name}="([^"]*)"`, "i").exec(xml)?.[1]?.trim() ?? "";

/** Parse the DigiLocker eAadhaar XML (Poi / Poa elements). The UID attribute is deliberately ignored. */
export function parseEaadhaar(xml: string, fallback: { name?: string; dob?: string; gender?: string } = {}): KycProfile {
  const poa = (n: string) => attr(xml, "Poa", n);
  const line1 = [poa("house"), poa("street"), poa("lm")].filter(Boolean).join(", ");
  const line2 = [poa("loc"), poa("vtc"), poa("subdist"), poa("po")].filter(Boolean).join(", ");
  return {
    name: attr(xml, "Poi", "name") || fallback.name || "",
    dob: isoDob(attr(xml, "Poi", "dob") || fallback.dob),
    gender: genderOf(attr(xml, "Poi", "gender") || fallback.gender),
    careOf: poa("co") || undefined,
    address: { line1: line1 || line2, line2: line1 ? line2 : undefined, city: poa("dist") || poa("vtc"), state: poa("state"), pincode: poa("pc"), country: poa("country") || "India" },
  };
}

/** An entry of DigiLocker's "issued documents" list (GET /public/oauth2/2/files/issued). */
export type IssuedDoc = { name?: string; doctype?: string; uri?: string; description?: string; issuer?: string; issuerid?: string };

/**
 * Find the ABC / APAAR ID among issued documents. The ABC ID card is issued by the Academic Bank of Credits (NAD);
 * DigiLocker URIs are "<issuer>-<doctype>-<docid>", and for this card the doc id is the 12-digit ABC ID.
 * Doctype names vary between issuers, so match on doctype, name, description or issuer.
 */
export function findAbcId(items: IssuedDoc[]): string | undefined {
  const isAbc = (d: IssuedDoc) => /\b(ABC|APAAR)(_?ID|CARD)?\b|academic bank of credits/i.test([d.doctype, d.name, d.description, d.issuer].filter(Boolean).join(" "));
  for (const d of items.filter(isAbc)) {
    const m = /(?:^|\D)(\d{12})(?:\D|$)/.exec(d.uri ?? "") ?? /(?:^|\D)(\d{12})(?:\D|$)/.exec(d.name ?? "");
    if (m) return m[1];
  }
  return undefined;
}

export const digilockerIdentity: IdentityAdapter = {
  name: "digilocker",

  async startVerification(input: StartVerificationInput): Promise<StartVerificationResult> {
    const c = cfg();
    const verificationRef = `kyc_${randomBytes(12).toString("hex")}`;
    const codeVerifier = b64url(randomBytes(32));
    const challenge = b64url(createHash("sha256").update(codeVerifier).digest());
    const redirectUri = input.returnUrl ?? c.redirectUri;
    const params = new URLSearchParams({
      response_type: "code",
      client_id: c.clientId,
      redirect_uri: redirectUri,
      state: verificationRef,
      code_challenge: challenge,
      code_challenge_method: "S256",
      dl_flow: "signup",
      verified_mobile: input.mobile.replace(/\D/g, "").slice(-10),
    });
    const state = { applicationId: input.applicationId, name: input.name ?? "", dob: input.dob ?? "", codeVerifier, redirectUri };
    return { verificationRef, otpSent: true, redirectUrl: `${c.base}/authorize?${params.toString()}`, state };
  },

  /** `otp` carries the OAuth authorization code returned to the callback. */
  async confirmOtp(input: ConfirmOtpInput): Promise<ConfirmOtpResult> {
    const c = cfg();
    const p = input.state;
    if (!p?.codeVerifier || !p.redirectUri) return { verified: false, token: "", nameMatch: false, reason: "DigiLocker session expired — please start again" };
    const tokenRes = await fetchJson<{ access_token: string; digilockerid?: string; name?: string; dob?: string; gender?: string; eaadhaar?: string }>(
      `${c.base}/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.otp,
          client_id: c.clientId,
          client_secret: c.clientSecret,
          redirect_uri: p.redirectUri,
          code_verifier: p.codeVerifier,
        }).toString(),
        label: "digilocker token",
      },
    );
    if (!tokenRes.access_token) return { verified: false, token: "", nameMatch: false, reason: "no access token" };
    if (tokenRes.eaadhaar && tokenRes.eaadhaar !== "Y") {
      return { verified: false, token: "", nameMatch: false, reason: "Aadhaar not linked to DigiLocker account" };
    }
    // eAadhaar demographics for prefill (address, gender). Best effort: fall back to the token's name/DOB/gender.
    let kyc: KycProfile;
    try {
      const res = await fetch(`${c.base.replace(/\/1$/, "/3")}/xml/eaadhaar`, { headers: { Authorization: `Bearer ${tokenRes.access_token}` } });
      kyc = parseEaadhaar(res.ok ? await res.text() : "", tokenRes);
    } catch {
      kyc = parseEaadhaar("", tokenRes);
    }
    // ABC / APAAR ID from issued documents (needs the "issued documents" scope; best effort).
    let abcId: string | undefined;
    try {
      const res = await fetch(`${c.base.replace(/\/1$/, "/2")}/files/issued`, { headers: { Authorization: `Bearer ${tokenRes.access_token}` } });
      if (res.ok) abcId = findAbcId(((await res.json()) as { items?: IssuedDoc[] }).items ?? []);
    } catch {
      /* not shared or not available: the applicant types it */
    }
    if (!kyc.name) return { verified: false, token: "", nameMatch: false, reason: "DigiLocker did not return Aadhaar details" };
    const nameMatch = p.name ? normaliseName(kyc.name) === normaliseName(p.name) : true;
    const salt = optionalEnv("APP_ENCRYPTION_KEY", "ssu-identity");
    // digilockerid is a stable, non-Aadhaar identifier; we still only keep its hash.
    const token = "idv_" + createHash("sha256").update(`${salt}|${tokenRes.digilockerid ?? input.verificationRef}|${p.applicationId}`).digest("hex");
    return { verified: true, token, nameMatch, kyc, abcId };
  },
};
