import { logSystem, runTimed, type JobContext, type JobResult } from "./types";

/** jobs-retention-purge (daily): `purge_expired_data()` honours data_retention and legal holds. */
export async function retentionPurgeJob(ctx: JobContext): Promise<JobResult> {
  return runTimed("retention-purge", async () => {
    const { data, error } = await ctx.db.rpc("purge_expired_data");
    if (error) throw new Error(error.message);
    const deleted = (data ?? {}) as Record<string, number>;
    await logSystem(ctx, "job.retention_purge", "data_retention", undefined, { deleted });
    return { deleted };
  });
}
