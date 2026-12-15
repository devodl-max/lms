import { fetchJson, optionalEnv, requireEnv } from "../env";
import type { EmailAdapter, EmailInput, EmailResult } from "./types";

interface ResendResponse {
  id: string;
}

export const resendEmail: EmailAdapter = {
  name: "resend",
  async send(input: EmailInput): Promise<EmailResult> {
    const apiKey = requireEnv("RESEND_API_KEY");
    const from = input.from ?? optionalEnv("EMAIL_FROM", "SSU Online <no-reply@srisriuniversity.edu.in>");
    const attachments = (input.attachments ?? []).map((a) => ({
      filename: a.filename,
      content: typeof a.content === "string" ? a.content : Buffer.from(a.content).toString("base64"),
      content_type: a.contentType,
    }));
    const res = await fetchJson<ResendResponse>("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
        reply_to: input.replyTo,
        attachments: attachments.length ? attachments : undefined,
      }),
      label: "resend send",
    });
    return { id: res.id, status: "sent" };
  },
};
