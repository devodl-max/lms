export type SmsProvider = "mock" | "msg91";

export interface SmsInput {
  /** E.164 or 10-digit Indian mobile; normalised to 91XXXXXXXXXX for MSG91. */
  to: string;
  /** Provider template id (MSG91 flow id). Falls back to MSG91_TEMPLATE_ID. */
  template?: string;
  /** Template variables (MSG91 flow variables). */
  vars?: Record<string, string | number>;
  /** Plain text fallback (used by the mock and when no template is configured). */
  text?: string;
}

export interface SmsResult {
  id: string;
  status: "sent" | "queued" | "failed";
}

export interface SmsAdapter {
  readonly name: SmsProvider;
  send(input: SmsInput): Promise<SmsResult>;
}
