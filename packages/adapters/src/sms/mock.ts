import { mockId } from "../env";
import { mockLog } from "../mock-log";
import type { SmsAdapter, SmsInput, SmsResult } from "./types";

function renderText(input: SmsInput): string {
  if (input.text) return input.text;
  const vars = Object.entries(input.vars ?? {})
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
  return `[template ${input.template ?? "default"}] ${vars}`;
}

export const mockSms: SmsAdapter = {
  name: "mock",
  async send(input: SmsInput): Promise<SmsResult> {
    const id = mockId("sms");
    const text = renderText(input);
    console.log(`\n========== MOCK SMS ==========\nTo: ${input.to}\n${text}\n==============================\n`);
    mockLog("sms", "send", `to ${input.to}: ${text.slice(0, 120)}`, { ...input, id, text });
    return { id, status: "sent" };
  },
};
