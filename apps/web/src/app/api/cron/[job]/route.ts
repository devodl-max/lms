import { timingSafeEqual } from "node:crypto";
import { apiError, apiJson } from "@/lib/api-auth";
import { nodeJobContext } from "@/lib/job-runtime";
import { isJobName, JOB_NAMES, runJob } from "@/lib/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vercel-cron compatible job runner. Accepts `Authorization: Bearer ${CRON_SECRET}` (what Vercel sends)
 * or `x-job-secret: ${JOB_SECRET}` (what the Supabase Edge Functions use). Schedules live in apps/web/vercel.json.
 *
 * GET  /api/cron/<job>            run with defaults
 * POST /api/cron/<job>  {payload} e.g. /api/cron/results {"batch_semester_id": "...", "publish": true}
 */
function authorised(request: Request): boolean {
  const auth = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim();
  const jobHeader = request.headers.get("x-job-secret")?.trim();
  const candidates: Array<[string | undefined, string | undefined]> = [
    [bearer, process.env.CRON_SECRET],
    [bearer, process.env.JOB_SECRET],
    [jobHeader, process.env.JOB_SECRET],
  ];
  return candidates.some(([given, expected]) => !!given && !!expected && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected)));
}

async function handle(request: Request, ctx: { params: Promise<{ job: string }> }) {
  if (!authorised(request)) return apiError(401, "Unauthorised: send Authorization: Bearer <CRON_SECRET> or x-job-secret.", "unauthenticated");
  const { job } = await ctx.params;
  if (!isJobName(job)) return apiError(404, `Unknown job "${job}". Known: ${JOB_NAMES.join(", ")}`, "not_found");
  let payload: Record<string, unknown> = {};
  if (request.method === "POST") {
    try {
      payload = (await request.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  } else {
    const url = new URL(request.url);
    for (const [k, v] of url.searchParams) payload[k] = v === "true" ? true : v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v;
  }
  const jobCtx = await nodeJobContext("vercel-cron");
  const result = await runJob(job, jobCtx, payload);
  return apiJson(result, { status: result.ok ? 200 : 500 });
}

export async function GET(request: Request, ctx: { params: Promise<{ job: string }> }) {
  return handle(request, ctx);
}

export async function POST(request: Request, ctx: { params: Promise<{ job: string }> }) {
  return handle(request, ctx);
}
