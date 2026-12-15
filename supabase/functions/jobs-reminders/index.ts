// jobs-reminders: 24h / 15min class reminders + 24h assignment & exam reminders (every 5 minutes).
import { json, preflight } from "../_shared/cors.ts";
import { jobContext, requireJobSecret } from "../_shared/db.ts";
import { withSend } from "../_shared/notify.ts";
import { remindersJob } from "../_shared/jobs/reminders.ts";

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  const denied = requireJobSecret(req);
  if (denied) return denied;
  const result = await remindersJob(withSend(jobContext("edge:jobs-reminders")));
  return json(result, result.ok ? 200 : 500);
});
