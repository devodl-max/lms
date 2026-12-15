// notify-dispatch: internal fan-out {user_id | user_ids, template_key, vars, channels?, link?, payload?, dedupe?}.
// Auth: x-job-secret (JOB_SECRET) or Authorization: Bearer <service role key>.
import { json, preflight, readJson } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { notify } from "../_shared/notify.ts";
import type { NotificationChannel } from "../_shared/jobs/notify-core.ts";
import type { TemplateVars } from "../_shared/jobs/template.ts";

interface Body {
  user_id?: string;
  user_ids?: string[];
  template_key?: string;
  vars?: TemplateVars;
  channels?: NotificationChannel[];
  link?: string;
  payload?: Record<string, unknown>;
  dedupe?: Record<string, unknown>;
  fallback?: { title: string; body?: string; sms?: string };
}

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return json({ ok: true, function: "notify-dispatch", method: "POST", body: "{user_id, template_key, vars, channels?, link?}" });
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const body = await readJson<Body>(req);
  const ids = [...new Set([...(body.user_ids ?? []), ...(body.user_id ? [body.user_id] : [])])];
  if (!ids.length || !body.template_key) return json({ ok: false, error: "user_id (or user_ids[]) and template_key are required" }, 400);
  const ctx = jobContext("edge:notify-dispatch");
  const results = [];
  for (const userId of ids) {
    try {
      const r = await notify(ctx, {
        userId,
        templateKey: body.template_key,
        vars: body.vars,
        channels: body.channels,
        link: body.link,
        payload: body.payload,
        dedupe: body.dedupe,
        fallback: body.fallback ?? { title: body.template_key.replace(/_/g, " ") },
      });
      results.push({ user_id: userId, ok: true, ...r });
    } catch (e) {
      results.push({ user_id: userId, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return json({ ok: results.every((r) => r.ok), sent: results.filter((r) => r.ok && !("skipped" in r && r.skipped)).length, results });
});
