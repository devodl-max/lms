import { mockId } from "../env";
import { mockLog } from "../mock-log";
import type { EmailAdapter, EmailInput, EmailResult } from "./types";

/** Strip tags so an HTML-only email is still readable in the console. */
export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Pull anything that looks like an OTP / verification code out of the message so testers can spot it. */
export function extractOtp(text: string): string | undefined {
  const m = text.match(/\b(?:otp|code|passcode|password)\b[^0-9A-Za-z]{0,20}([0-9]{4,8}|[A-Za-z0-9!@#$%^&*]{8,20})/i);
  return m?.[1];
}

export const mockEmail: EmailAdapter = {
  name: "mock",
  async send(input: EmailInput): Promise<EmailResult> {
    const id = mockId("email");
    const to = Array.isArray(input.to) ? input.to.join(", ") : input.to;
    const body = input.text ?? (input.html ? htmlToText(input.html) : "");
    const otp = extractOtp(body) ?? extractOtp(input.subject);
    const attachments = (input.attachments ?? []).map((a) => a.filename);
    const block = [
      "",
      "========== MOCK EMAIL ==========",
      `To:      ${to}`,
      `From:    ${input.from ?? process.env.EMAIL_FROM ?? "SSU Online <no-reply@srisriuniversity.edu.in>"}`,
      `Subject: ${input.subject}`,
      otp ? `OTP:     ${otp}` : undefined,
      attachments.length ? `Attach:  ${attachments.join(", ")}` : undefined,
      "--------------------------------",
      body.slice(0, 2000),
      "================================",
      "",
    ]
      .filter((l) => l !== undefined)
      .join("\n");
    console.log(block);
    mockLog("email", "send", `to ${to}: ${input.subject}${otp ? ` (OTP ${otp})` : ""}`, {
      id,
      to,
      subject: input.subject,
      text: body,
      html: input.html,
      otp,
      attachments,
    });
    return { id, status: "sent" };
  },
};
