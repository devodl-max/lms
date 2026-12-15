import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";

/**
 * Safe loader for `@ssu/adapters`. The package is built concurrently; until it exports `adapters`
 * these local mocks keep every public/mentor flow working end-to-end (and log what they "sent").
 * Each adapter is resolved individually so a partially-landed package still works.
 */
/** eAadhaar demographics returned by DigiLocker (never the Aadhaar number). Mirrors KycProfile in @ssu/adapters. */
export type KycLite = { name: string; dob: string; gender: "male" | "female" | "other"; careOf?: string; address: { line1: string; line2?: string; city: string; state: string; pincode: string; country?: string } };
export type IdentityAdapterLite = {
  readonly name?: string;
  startVerification(input: { applicationId: string; name?: string; dob?: string; mobile: string; returnUrl?: string; simulate?: Partial<KycLite> & { abcId?: string } }): Promise<{ verificationRef: string; otpSent: boolean; redirectUrl?: string; state?: Record<string, string> }>;
  confirmOtp(input: { verificationRef: string; otp: string; state?: Record<string, string> }): Promise<{ verified: boolean; token: string; nameMatch: boolean; reason?: string; kyc?: KycLite; abcId?: string }>;
};
export type PaymentAdapterLite = {
  createOrder(input: { invoiceId: string; amount: number; currency?: string; studentId: string; notes?: Record<string, string> }): Promise<{ orderId: string; gateway: string; checkout: { orderId: string; amount: number; currency: string; mockCheckoutUrl?: string; key?: string } }>;
};
export type SmsAdapterLite = { send(input: { to: string; text?: string; template?: string; vars?: Record<string, string | number> }): Promise<{ id: string; status: string }> };
export type EmailAdapterLite = { send(input: { to: string | string[]; subject: string; html?: string; text?: string }): Promise<{ id: string; status: string }> };
export type MeetingsAdapterLite = {
  createMeeting(input: { subject: string; startsAt: string; endsAt: string; coOrganizerEmail?: string; sessionId: string; participants?: { email: string; name?: string }[] }): Promise<{ meetingId: string; joinUrl: string; provider: "teams" }>;
};
export type AdaptersLite = { identity: IdentityAdapterLite; payment: PaymentAdapterLite; sms: SmsAdapterLite; email: EmailAdapterLite; meetings: MeetingsAdapterLite };

/** The only OTP the local identity mock accepts (mirrors the package mock). */
export const MOCK_IDENTITY_OTP = "123456";
export const MOCK_WEBHOOK_SECRET = "mock";

const pendingIdentity = new Map<string, { kyc: KycLite; abcId?: string; expires: number }>();
const SAMPLE_KYC: KycLite = { name: "Ananya Mohanty", dob: "1999-08-14", gender: "female", careOf: "D/O Prakash Mohanty", address: { line1: "Plot 42, Sector 6, CDA", city: "Cuttack", state: "Odisha", pincode: "753014", country: "India" } };

function log(kind: string, msg: string) {
  console.log(`\n========== MOCK ${kind.toUpperCase()} (local fallback) ==========\n${msg}\n==============================\n`);
}

const localMocks: AdaptersLite = {
  identity: {
    name: "mock",
    async startVerification(input) {
      const verificationRef = `kyc_local_${randomBytes(8).toString("hex")}`;
      const sim = input.simulate ?? {};
      const { abcId: _abc, ...simKyc } = sim; // eslint-disable-line @typescript-eslint/no-unused-vars
      const kyc: KycLite = { ...SAMPLE_KYC, ...simKyc, name: sim.name || input.name || SAMPLE_KYC.name, dob: sim.dob || input.dob || SAMPLE_KYC.dob, address: { ...SAMPLE_KYC.address, ...(sim.address ?? {}) } };
      pendingIdentity.set(verificationRef, { kyc, abcId: /^\d{12}$/.test(sim.abcId ?? "") ? sim.abcId : undefined, expires: Date.now() + 10 * 60_000 });
      log("aadhaar otp", `To: ${input.mobile}\nOTP: ${MOCK_IDENTITY_OTP}\nRef: ${verificationRef}`);
      return { verificationRef, otpSent: true };
    },
    async confirmOtp(input) {
      const p = pendingIdentity.get(input.verificationRef);
      if (!p || p.expires < Date.now()) return { verified: false, token: "", nameMatch: false, reason: "unknown or expired verification reference" };
      if (input.otp.trim() !== MOCK_IDENTITY_OTP) return { verified: false, token: "", nameMatch: false, reason: "incorrect OTP" };
      pendingIdentity.delete(input.verificationRef);
      const salt = process.env.APP_ENCRYPTION_KEY ?? "mock-identity-salt";
      const token = "idv_" + createHash("sha256").update([salt, input.verificationRef, p.kyc.name].join("|")).digest("hex");
      return { verified: true, token, nameMatch: true, kyc: p.kyc, abcId: p.abcId };
    },
  },
  payment: {
    async createOrder(input) {
      const orderId = `order_mock_${Date.now()}`;
      const currency = input.currency ?? "INR";
      log("payment", `createOrder ${orderId} for invoice ${input.invoiceId}: ${currency} ${input.amount}`);
      return { orderId, gateway: "mock", checkout: { orderId, amount: Math.round(input.amount * 100), currency, mockCheckoutUrl: `/pay/${orderId}` } };
    },
  },
  sms: {
    async send(input) {
      log("sms", `To: ${input.to}\n${input.text ?? JSON.stringify(input.vars ?? {})}`);
      return { id: `sms_${Date.now()}`, status: "sent" };
    },
  },
  email: {
    async send(input) {
      log("email", `To: ${Array.isArray(input.to) ? input.to.join(", ") : input.to}\nSubject: ${input.subject}\n\n${input.text ?? input.html ?? ""}`);
      return { id: `email_${Date.now()}`, status: "sent" };
    },
  },
  meetings: {
    async createMeeting(input) {
      const meetingId = `mtg_${randomBytes(6).toString("hex")}`;
      log("teams", `createMeeting ${meetingId}: ${input.subject} ${input.startsAt} -> ${input.endsAt}`);
      return { meetingId, joinUrl: `https://teams.microsoft.com/l/meetup-join/mock/${meetingId}`, provider: "teams" };
    },
  },
};

export async function getAdapters(): Promise<AdaptersLite> {
  try {
    const mod = (await import("@ssu/adapters")) as unknown as { adapters?: Partial<AdaptersLite> };
    const a = mod.adapters;
    if (a && typeof a === "object") {
      return {
        identity: a.identity ?? localMocks.identity,
        payment: a.payment ?? localMocks.payment,
        sms: a.sms ?? localMocks.sms,
        email: a.email ?? localMocks.email,
        meetings: a.meetings ?? localMocks.meetings,
      };
    }
  } catch {
    /* package not ready yet: use local mocks */
  }
  return localMocks;
}

/** Signs a mock webhook body the way the package mock does (sha256 HMAC, secret "mock"). */
export function signMockWebhook(rawBody: string) {
  return createHmac("sha256", MOCK_WEBHOOK_SECRET).update(rawBody).digest("hex");
}
