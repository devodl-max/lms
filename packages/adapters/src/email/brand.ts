import type { EmailInput } from "./types";

/**
 * Branded email layout applied to every email sent through the email adapter (mock or real):
 * header with the iconic SSU building, the message, and a footer with the university name and
 * tagline. The tagline is read from platform_settings.tagline over Supabase REST (cached 60 s),
 * so it is never hard-coded; if settings are unreachable the tagline line is simply omitted.
 */
let cache: { at: number; tagline: string } | null = null;

async function tagline(): Promise<string> {
  if (cache && Date.now() - cache.at < 60_000) return cache.tagline;
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  let value = "";
  if (url && key) {
    try {
      const res = await fetch(`${url}/rest/v1/platform_settings?key=eq.tagline&select=value`, { headers: { apikey: key, authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(3000) });
      const rows = (await res.json()) as { value?: unknown }[];
      if (typeof rows?.[0]?.value === "string") value = rows[0].value;
    } catch {
      /* leave empty */
    }
  }
  cache = { at: Date.now(), tagline: value };
  return value;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function brandEmail(input: EmailInput): Promise<EmailInput> {
  if (input.html?.includes('data-ssu-layout="1"')) return input; // already wrapped
  const app = (process.env.NEXT_PUBLIC_APP_URL ?? "https://online.srisriuniversity.edu.in").replace(/\/$/, "");
  const tag = await tagline();
  const inner = input.html ?? `<p>${esc(input.text ?? "").replace(/\n/g, "<br/>")}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#fbf6ee;font-family:Arial,Helvetica,sans-serif;color:#2a1a14" data-ssu-layout="1">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf6ee"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #eadbc4">
<tr><td style="background:#9a3b2e"><img src="${app}/brand/ssu-iconic-building-wide-480.jpg" width="600" alt="Sri Sri University" style="display:block;width:100%;height:auto;max-height:220px;object-fit:cover"/></td></tr>
<tr><td style="background:#9a3b2e;padding:14px 24px;color:#ffffff"><div style="font-family:Georgia,serif;font-size:20px;font-weight:bold">Sri Sri University</div><div style="font-size:12px;letter-spacing:2px;color:#f7dfb3">ONLINE &amp; DISTANCE LEARNING</div></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">${inner}</td></tr>
<tr><td style="padding:16px 24px;background:#eadbc4;font-size:12px;color:#6e2a20">Sri Sri University · Centre for Distance &amp; Online Education, Cuttack, Odisha${tag ? `<br/><i style="font-family:Georgia,serif;color:#24456f;font-size:13px">${esc(tag)}</i>` : ""}<br/><a href="${app}" style="color:#24456f">${app.replace(/^https?:\/\//, "")}</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${input.text ?? (input.html ? input.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "")}\n\n—\nSri Sri University · Online & Distance Learning${tag ? `\n${tag}` : ""}\n${app}`;
  return { ...input, html, text };
}
