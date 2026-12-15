export type EmailProvider = "mock" | "resend";

export interface EmailAttachment {
  filename: string;
  /** Raw bytes or a base64 string. */
  content: Uint8Array | string;
  contentType?: string;
}

export interface EmailInput {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
}

export interface EmailResult {
  id: string;
  status: "sent" | "queued" | "failed";
}

export interface EmailAdapter {
  readonly name: EmailProvider;
  send(input: EmailInput): Promise<EmailResult>;
}
