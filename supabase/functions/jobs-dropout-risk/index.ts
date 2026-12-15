// jobs-dropout-risk: score active students, alert mentors for 'high', snapshot into platform_settings (weekly Mon 03:00 IST).
import { json, preflight } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { withSend } from "../_shared/notify.ts";
import { dropoutRiskJob } from "../_shared/jobs/dropout.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const result = await dropoutRiskJob(withSend(jobContext("edge:jobs-dropout-risk")));
  return json(result, result.ok ? 200 : 500);
});
