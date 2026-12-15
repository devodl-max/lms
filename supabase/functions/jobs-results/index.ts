// jobs-results: {batch_semester_id, publish, promote?, notify?, actor_id?} -> process_results (+ run_promotion).
import { json, preflight, readJson } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { withSend } from "../_shared/notify.ts";
import { resultsJob, type ResultsJobInput } from "../_shared/jobs/results.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const body = await readJson<ResultsJobInput>(req);
  if (!body.batch_semester_id) return json({ ok: false, error: "batch_semester_id is required" }, 400);
  const result = await resultsJob(withSend(jobContext("edge:jobs-results")), body);
  return json(result, result.ok ? 200 : 500);
});
