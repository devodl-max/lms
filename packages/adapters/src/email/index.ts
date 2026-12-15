import { adapterName } from "../env";
import { mockEmail } from "./mock";
import { resendEmail } from "./real";
import type { EmailAdapter } from "./types";
import { brandEmail } from "./brand";

export * from "./types";
export { mockEmail, htmlToText, extractOtp } from "./mock";
export { resendEmail } from "./real";
export { brandEmail } from "./brand";

/** Resolves the provider and applies the branded SSU layout (building header + settings tagline) to every email. */
export function resolveEmail(): EmailAdapter {
  const base = adapterName("ADAPTER_EMAIL", ["mock", "resend"] as const, "mock") === "resend" ? resendEmail : mockEmail;
  return { name: base.name, send: async (input) => base.send(await brandEmail(input)) };
}
