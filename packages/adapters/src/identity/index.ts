import { adapterName } from "../env";
import { mockIdentity } from "./mock";
import { digilockerIdentity } from "./real";
import type { IdentityAdapter } from "./types";

export * from "./types";
export { mockIdentity, MOCK_IDENTITY_OTP, MOCK_KYC_SAMPLE, mockKyc, opaqueIdentityToken } from "./mock";
export { digilockerIdentity, parseEaadhaar, findAbcId } from "./real";

export function resolveIdentity(): IdentityAdapter {
  return adapterName("ADAPTER_IDENTITY", ["mock", "digilocker"] as const, "mock") === "digilocker"
    ? digilockerIdentity
    : mockIdentity;
}
