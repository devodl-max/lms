export type IdentityProvider = "mock" | "digilocker";

/** Demographic data DigiLocker returns from the eAadhaar document. Never contains the Aadhaar number. */
export interface KycProfile {
  name: string;
  /** ISO date (YYYY-MM-DD). */
  dob: string;
  gender: "male" | "female" | "other";
  /** "S/O", "D/O", "C/O" name printed on Aadhaar, when present. */
  careOf?: string;
  address: { line1: string; line2?: string; city: string; state: string; pincode: string; country?: string };
}

export interface StartVerificationInput {
  applicationId: string;
  /** Name / DOB to compare with, when the applicant typed them before eKYC (optional: DigiLocker-first flows fetch them). */
  name?: string;
  dob?: string;
  mobile: string;
  /** Where the provider should send the user back after consent (DigiLocker OAuth). */
  returnUrl?: string;
  /** Mock only: the eAadhaar data (and ABC ID) the simulated DigiLocker returns. Ignored by real providers. */
  simulate?: Partial<KycProfile> & { abcId?: string };
}

/**
 * Provider state the caller must keep server-side between start and confirm (PKCE verifier, redirect URI…).
 * Persist it (e.g. a DB row keyed by verificationRef) and pass it back to confirmOtp: serverless instances do not
 * share memory. Never send it to the browser.
 */
export type IdentityState = Record<string, string>;

export interface StartVerificationResult {
  verificationRef: string;
  otpSent: boolean;
  /** Provider-hosted consent page, when the flow is redirect-based. */
  redirectUrl?: string;
  state?: IdentityState;
}

export interface ConfirmOtpInput {
  verificationRef: string;
  otp: string;
  /** What startVerification returned in `state`. */
  state?: IdentityState;
}

export interface ConfirmOtpResult {
  verified: boolean;
  /**
   * Opaque token to store in profiles.aadhaar_ref. It is a salted hash and can never be
   * reversed into an Aadhaar number.
   */
  token: string;
  /** Whether the name on the ID matched the applicant's name. */
  nameMatch: boolean;
  /** Human-readable reason when verified=false. */
  reason?: string;
  /** eKYC data fetched from DigiLocker (prefills the application). */
  kyc?: KycProfile;
  /** 12-digit ABC / APAAR ID found among the user's DigiLocker issued documents, if any. */
  abcId?: string;
}

export interface IdentityAdapter {
  readonly name: IdentityProvider;
  startVerification(input: StartVerificationInput): Promise<StartVerificationResult>;
  confirmOtp(input: ConfirmOtpInput): Promise<ConfirmOtpResult>;
}
