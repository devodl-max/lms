import { adapterName } from "../env";
import { mockSms } from "./mock";
import { msg91Sms } from "./real";
import type { SmsAdapter } from "./types";

export * from "./types";
export { mockSms } from "./mock";
export { msg91Sms, normaliseMobile } from "./real";

export function resolveSms(): SmsAdapter {
  return adapterName("ADAPTER_SMS", ["mock", "msg91"] as const, "mock") === "msg91" ? msg91Sms : mockSms;
}
