// jobs-create-meetings: Teams meetings for sessions in the next 7 days (daily 02:00 IST).
import { json, preflight, readJson } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { createMeetingsJob } from "../_shared/jobs/meetings.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const body = await readJson<{ days?: number }>(req);
  const result = await createMeetingsJob(jobContext("edge:jobs-create-meetings"), { days: typeof body.days === "number" ? body.days : undefined });
  return json(result, result.ok ? 200 : 500);
});
