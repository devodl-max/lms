/**
 * Edge-side notification helper. Delivery is "mock" here (recorded in activity_logs as notify.sent);
 * real email/SMS providers are called from the Next.js app through `@ssu/adapters`. To send from the Edge
 * with real providers, set RESEND_API_KEY / MSG91_AUTH_KEY secrets - `edgeSendHook` then posts to them directly.
 */
import type { JobContext, JobHooks } from "./jobs/types.ts";
import { dispatchNotification, type DispatchInput, type DispatchResult } from "./jobs/notify-core.ts";

/** Tagline from platform_settings (single source); empty when unavailable. */
async function edgeTagline(env: JobContext["env"]): Promise<string> {
  const url = env("SUPABASE_URL"), key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return "";
  try {
    const res = await fetch(`${url}/rest/v1/platform_settings?key=eq.tagline&select=value`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
    const rows = (await res.json()) as { value?: unknown }[];
    return typeof rows?.[0]?.value === "string" ? rows[0].value : "";
  } catch {
    return "";
  }
}

export function edgeSendHook(env: JobContext["env"]): JobHooks["send"] | undefined {
  const resend = env("RESEND_API_KEY");
  const msg91 = env("MSG91_AUTH_KEY");
  if (!resend && !msg91) return undefined;
  return async (msg) => {
    if (msg.channel === "email" && resend) {
      const tagline = await edgeTagline(env);
      const app = (env("APP_URL") ?? env("NEXT_PUBLIC_APP_URL") ?? "https://online.srisriuniversity.edu.in").replace(/\/$/, "");
      const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
      // Same branded layout as packages/adapters/src/email/brand.ts: building header + tagline footer.
      const html = `<div style="max-width:600px;margin:auto;font-family:Arial,sans-serif;color:#2a1a14;border:1px solid #eadbc4;border-radius:14px;overflow:hidden"><img src="${app}/brand/ssu-iconic-building-wide-480.jpg" alt="Sri Sri University" style="display:block;width:100%;max-height:220px;object-fit:cover"/><div style="background:#9a3b2e;color:#fff;padding:12px 20px;font-family:Georgia,serif;font-size:18px;font-weight:bold">Sri Sri University</div><div style="padding:20px;line-height:1.55">${esc(msg.body).replace(/\n/g, "<br/>")}</div><div style="background:#eadbc4;padding:12px 20px;font-size:12px;color:#6e2a20">Centre for Distance &amp; Online Education, Cuttack${tagline ? `<br/><i style="color:#24456f">${esc(tagline)}</i>` : ""}</div></div>`;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${resend}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env("EMAIL_FROM") ?? "SSU Online <no-reply@srisriuniversity.edu.in>", to: [msg.to], subject: msg.subject, html, text: `${msg.body}\n\n—\nSri Sri University · Online & Distance Learning${tagline ? `\n${tagline}` : ""}` }),
      });
      if (!res.ok) throw new Error(`resend ${res.status}`);
    } else if (msg.channel === "sms" && msg91) {
      const mobile = msg.to.replace(/\D/g, "").replace(/^0+/, "");
      const res = await fetch("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: { authkey: msg91, "content-type": "application/json" },
        body: JSON.stringify({ template_id: env("MSG91_TEMPLATE_ID"), sender: env("MSG91_SENDER_ID") ?? "SSUODL", mobiles: mobile.length === 10 ? `91${mobile}` : mobile, VAR1: msg.body }),
      });
      if (!res.ok) throw new Error(`msg91 ${res.status}`);
    }
  };
}

export function withSend(ctx: JobContext): JobContext {
  return { ...ctx, hooks: { ...(ctx.hooks ?? {}), send: edgeSendHook(ctx.env) } };
}

export async function notify(ctx: JobContext, input: DispatchInput): Promise<DispatchResult> {
  return dispatchNotification(withSend(ctx), input);
}
