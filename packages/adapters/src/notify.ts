import { getAdapter } from "./registry";
import type { EmailResult } from "./email/types";
import type { SmsResult } from "./sms/types";

export type NotifyChannel = "email" | "sms" | "push";

/** Replace `{{key}}` placeholders; unknown keys are left as-is so missing data is visible. */
export function renderTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key: string) => {
    const v = vars[key];
    return v === undefined || v === null ? match : String(v);
  });
}

export interface SendMultiInput {
  channels: NotifyChannel[];
  to: { email?: string; mobile?: string; userId?: string };
  subject: string;
  /** Email body; HTML is detected by the presence of a tag, otherwise wrapped in <p>. */
  body: string;
  /** Short SMS text; falls back to the subject when omitted. */
  sms?: string;
  vars?: Record<string, string | number>;
  smsTemplate?: string;
}

export interface SendMultiResult {
  email?: EmailResult | { status: "skipped"; reason: string };
  sms?: SmsResult | { status: "skipped"; reason: string };
  push?: { status: "queued" | "skipped"; reason?: string };
}

function looksLikeHtml(s: string): boolean {
  return /<[a-z][\s\S]*>/i.test(s);
}

/** Fan a notification out to email/sms/push. Push is a no-op placeholder (web push lives in the app). */
export async function sendMulti(input: SendMultiInput): Promise<SendMultiResult> {
  const vars = input.vars ?? {};
  const subject = renderTemplate(input.subject, vars);
  const body = renderTemplate(input.body, vars);
  const out: SendMultiResult = {};
  const tasks: Promise<void>[] = [];

  if (input.channels.includes("email")) {
    if (!input.to.email) out.email = { status: "skipped", reason: "no email address" };
    else
      tasks.push(
        getAdapter("email")
          .send({
            to: input.to.email,
            subject,
            html: looksLikeHtml(body) ? body : `<p>${body.replace(/\n/g, "<br/>")}</p>`,
            text: looksLikeHtml(body) ? undefined : body,
          })
          .then((r) => {
            out.email = r;
          }),
      );
  }

  if (input.channels.includes("sms")) {
    if (!input.to.mobile) out.sms = { status: "skipped", reason: "no mobile number" };
    else
      tasks.push(
        getAdapter("sms")
          .send({ to: input.to.mobile, text: renderTemplate(input.sms ?? subject, vars), template: input.smsTemplate, vars })
          .then((r) => {
            out.sms = r;
          }),
      );
  }

  if (input.channels.includes("push")) {
    out.push = input.to.userId ? { status: "queued" } : { status: "queued", reason: "no userId; app decides recipients" };
  }

  await Promise.all(tasks);
  return out;
}

export const notify = { renderTemplate, sendMulti };
