// jobs-retention-purge: purge_expired_data() honouring data_retention + legal holds (daily 04:00 IST).
import { json, preflight } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { retentionPurgeJob } from "../_shared/jobs/purge.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const result = await retentionPurgeJob(jobContext("edge:jobs-retention-purge"));
  return json(result, result.ok ? 200 : 500);
});
