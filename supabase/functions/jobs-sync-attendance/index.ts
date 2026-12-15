// jobs-sync-attendance: pull Teams attendance reports for ended sessions (hourly).
import { json, preflight, readJson } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { syncAttendanceJob } from "../_shared/jobs/attendance.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const body = await readJson<{ limit?: number }>(req);
  const result = await syncAttendanceJob(jobContext("edge:jobs-sync-attendance"), { limit: typeof body.limit === "number" ? body.limit : undefined });
  return json(result, result.ok ? 200 : 500);
});
