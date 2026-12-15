import { syncAttendanceJob } from "./attendance";
import { dropoutRiskJob } from "./dropout";
import { createMeetingsJob } from "./meetings";
import { retentionPurgeJob } from "./purge";
import { remindersJob } from "./reminders";
import { resultsJob, type ResultsJobInput } from "./results";
import type { JobContext, JobResult } from "./types";

export * from "./types";
export * from "./template";
export * from "./notify-core";
export * from "./webhooks";
export { createMeetingsJob, remindersJob, syncAttendanceJob, dropoutRiskJob, retentionPurgeJob, resultsJob };
export type { ResultsJobInput };

export const JOB_NAMES = ["create-meetings", "reminders", "sync-attendance", "dropout-risk", "retention-purge", "results"] as const;
export type JobName = (typeof JOB_NAMES)[number];

export function isJobName(x: string): x is JobName {
  return (JOB_NAMES as readonly string[]).includes(x);
}

/** Dispatch a job by name (used by /api/cron/[job] and the Edge Functions). */
export async function runJob(name: JobName, ctx: JobContext, payload: Record<string, unknown> = {}): Promise<JobResult> {
  switch (name) {
    case "create-meetings":
      return createMeetingsJob(ctx, { days: typeof payload.days === "number" ? payload.days : undefined });
    case "reminders":
      return remindersJob(ctx, { daily: payload.daily === true });
    case "sync-attendance":
      return syncAttendanceJob(ctx, { limit: typeof payload.limit === "number" ? payload.limit : undefined });
    case "dropout-risk":
      return dropoutRiskJob(ctx);
    case "retention-purge":
      return retentionPurgeJob(ctx);
    case "results":
      return resultsJob(ctx, payload as unknown as ResultsJobInput);
  }
}
