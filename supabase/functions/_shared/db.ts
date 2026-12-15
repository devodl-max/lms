import { createClient } from "jsr:@supabase/supabase-js@2";
import { json } from "./cors.ts";
import { safeEqual, type JobContext, type JobDb } from "./jobs/types.ts";

/** Service-role client (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by the platform). */
export function adminClient(): JobDb {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as JobDb;
}

export function env(key: string): string | undefined {
  return Deno.env.get(key) ?? undefined;
}

export function jobContext(actor: string): JobContext {
  return { db: adminClient(), env, actor };
}

/**
 * Job functions are called by the scheduler with `x-job-secret: <JOB_SECRET>`.
 * Also accepts `Authorization: Bearer <JOB_SECRET>` or the project's service-role key, so the dashboard/CLI can trigger them.
 */
export function requireJobSecret(req: Request): Response | null {
  const expected = Deno.env.get("JOB_SECRET") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!expected) return json({ ok: false, error: "JOB_SECRET is not configured (supabase secrets set JOB_SECRET=...)" }, 500);
  const header = req.headers.get("x-job-secret")?.trim() ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim() ?? "";
  const ok = (header && safeEqual(header, expected)) || (bearer && (safeEqual(bearer, expected) || (serviceKey && safeEqual(bearer, serviceKey))));
  if (!ok) return json({ ok: false, error: "unauthorised: x-job-secret header required" }, 401);
  return null;
}
