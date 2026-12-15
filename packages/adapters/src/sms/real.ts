import { fetchJson, optionalEnv, requireEnv } from "../env";
import type { SmsAdapter, SmsInput, SmsResult } from "./types";

/** Normalise Indian mobiles to MSG91's 91XXXXXXXXXX format. */
export function normaliseMobile(to: string): string {
  const digits = to.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

interface Msg91Response {
  type?: string;
  message?: string;
  request_id?: string;
}

export const msg91Sms: SmsAdapter = {
  name: "msg91",
  async send(input: SmsInput): Promise<SmsResult> {
    const authkey = requireEnv("MSG91_AUTH_KEY");
    const template_id = input.template ?? requireEnv("MSG91_TEMPLATE_ID");
    const sender = optionalEnv("MSG91_SENDER_ID", "SSUODL");
    const vars: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.vars ?? {})) vars[k] = String(v);
    if (input.text && !("text" in vars)) vars.text = input.text;

    const res = await fetchJson<Msg91Response>("https://control.msg91.com/api/v5/flow/", {
      method: "POST",
      headers: { authkey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        template_id,
        sender,
        short_url: "0",
        recipients: [{ mobiles: normaliseMobile(input.to), ...vars }],
      }),
      label: "msg91 flow",
    });
    const ok = res.type === "success";
    return { id: res.request_id ?? res.message ?? `msg91_${Date.now()}`, status: ok ? "sent" : "failed" };
  },
};
