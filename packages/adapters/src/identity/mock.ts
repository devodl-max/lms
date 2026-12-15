import { createHash, randomBytes } from "node:crypto";
import { mockLog } from "../mock-log";
import type { ConfirmOtpInput, ConfirmOtpResult, IdentityAdapter, KycProfile, StartVerificationInput, StartVerificationResult } from "./types";

/** The only OTP the mock accepts. */
export const MOCK_IDENTITY_OTP = "123456";

/** What the simulated DigiLocker returns when the tester does not edit the sample eAadhaar data. */
export const MOCK_KYC_SAMPLE: KycProfile = {
  name: "Ananya Mohanty",
  dob: "1999-08-14",
  gender: "female",
  careOf: "D/O Prakash Mohanty",
  address: { line1: "Plot 42, Sector 6, CDA", line2: "Near Markat Nagar", city: "Cuttack", state: "Odisha", pincode: "753014", country: "India" },
};

const pending = new Map<string, { applicationId: string; name: string; kyc: KycProfile; abcId?: string; attempts: number; expiresAt: number }>();
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

/** Opaque, non-reversible token for aadhaar_ref: sha256(salt + ref + name). */
export function opaqueIdentityToken(parts: string[]): string {
  const salt = process.env.APP_ENCRYPTION_KEY ?? "mock-identity-salt";
  return "idv_" + createHash("sha256").update([salt, ...parts].join("|")).digest("hex");
}

/** Merge the simulated eAadhaar data over the sample (mock only). */
export function mockKyc(sim?: Partial<KycProfile>, fallbackName?: string, fallbackDob?: string): KycProfile {
  const s = sim ?? {};
  return {
    name: (s.name || fallbackName || MOCK_KYC_SAMPLE.name).trim(),
    dob: s.dob || fallbackDob || MOCK_KYC_SAMPLE.dob,
    gender: s.gender ?? MOCK_KYC_SAMPLE.gender,
    careOf: s.careOf ?? MOCK_KYC_SAMPLE.careOf,
    address: { ...MOCK_KYC_SAMPLE.address, ...(s.address ?? {}) },
  };
}

export const mockIdentity: IdentityAdapter = {
  name: "mock",

  async startVerification(input: StartVerificationInput): Promise<StartVerificationResult> {
    const verificationRef = `kyc_mock_${randomBytes(8).toString("hex")}`;
    const kyc = mockKyc(input.simulate, input.name, input.dob);
    const abcId = /^\d{12}$/.test(input.simulate?.abcId ?? "") ? input.simulate!.abcId : undefined;
    const expiresAt = Date.now() + OTP_TTL_MS;
    pending.set(verificationRef, { applicationId: input.applicationId, name: kyc.name, kyc, abcId, attempts: 0, expiresAt });
    console.log(`\n========== MOCK DIGILOCKER / AADHAAR OTP ==========\nTo: ${input.mobile}\nOTP: ${MOCK_IDENTITY_OTP}\n===================================================\n`);
    mockLog("identity", "startVerification", `${verificationRef} for ${kyc.name} (${input.mobile}); OTP ${MOCK_IDENTITY_OTP}`, {
      verificationRef,
      applicationId: input.applicationId,
      mobile: input.mobile,
      otp: MOCK_IDENTITY_OTP,
    });
    // Like the real adapter, hand the session back so the app can persist it (another instance may confirm).
    return { verificationRef, otpSent: true, state: { applicationId: input.applicationId, kyc: JSON.stringify(kyc), abcId: abcId ?? "", expiresAt: String(expiresAt) } };
  },

  async confirmOtp(input: ConfirmOtpInput): Promise<ConfirmOtpResult> {
    const st = input.state;
    const p = pending.get(input.verificationRef) ?? (st?.kyc ? (() => {
      const kyc = JSON.parse(st.kyc) as KycProfile;
      const restored = { applicationId: st.applicationId, name: kyc.name, kyc, abcId: st.abcId || undefined, attempts: 0, expiresAt: Number(st.expiresAt) || 0 };
      pending.set(input.verificationRef, restored);
      return restored;
    })() : undefined);
    const fail = (reason: string): ConfirmOtpResult => {
      mockLog("identity", "confirmOtp", `${input.verificationRef} rejected: ${reason}`);
      return { verified: false, token: "", nameMatch: false, reason };
    };
    if (!p) return fail("unknown or expired verification reference");
    if (Date.now() > p.expiresAt) {
      pending.delete(input.verificationRef);
      return fail("OTP expired");
    }
    p.attempts++;
    if (p.attempts > MAX_ATTEMPTS) {
      pending.delete(input.verificationRef);
      return fail("too many attempts");
    }
    if (input.otp.trim() !== MOCK_IDENTITY_OTP) return fail("incorrect OTP");
    pending.delete(input.verificationRef);
    const token = opaqueIdentityToken([input.verificationRef, p.applicationId, p.name.toLowerCase()]);
    mockLog("identity", "confirmOtp", `${input.verificationRef} verified; token ${token.slice(0, 16)}...`, { applicationId: p.applicationId });
    return { verified: true, token, nameMatch: true, kyc: p.kyc, abcId: p.abcId };
  },
};
