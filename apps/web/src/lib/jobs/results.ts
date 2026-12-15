import { dispatchNotification } from "./notify-core";
import { logSystem, runTimed, type JobContext, type JobResult } from "./types";

export interface ResultsJobInput {
  batch_semester_id: string;
  publish?: boolean;
  /** Run the promotion engine after publishing (defaults to `publish`). */
  promote?: boolean;
  /** Notify students with the `result_published` template when publishing (default true). */
  notify?: boolean;
  /** Acting admin profile id (for status_transitions.actor_id). */
  actor_id?: string;
}

/** jobs-results: process_results(batch_semester_id, publish) then optionally run_promotion. */
export async function resultsJob(ctx: JobContext, input: ResultsJobInput): Promise<JobResult> {
  return runTimed("results", async () => {
    if (!input?.batch_semester_id) throw new Error("batch_semester_id is required");
    const publish = !!input.publish;
    const promote = input.promote ?? publish;
    const { data: processed, error } = await ctx.db.rpc("process_results", {
      p_batch_semester_id: input.batch_semester_id,
      p_publish: publish,
      p_actor: input.actor_id ?? undefined,
    });
    if (error) throw new Error(error.message);
    let promoted: number | null = null;
    if (publish && promote) {
      const { data: n, error: pErr } = await ctx.db.rpc("run_promotion", { p_batch_semester_id: input.batch_semester_id, p_actor: input.actor_id ?? undefined });
      if (pErr) throw new Error(pErr.message);
      promoted = n as number;
    }
    let notified = 0;
    if (publish && (input.notify ?? true)) {
      const { data: srs } = await ctx.db
        .from("semester_results")
        .select("sgpa, enrolments(student_id), batch_semesters(semesters(number))")
        .eq("batch_semester_id", input.batch_semester_id);
      type Row = { sgpa: number | null; enrolments: { student_id: string } | null; batch_semesters: { semesters: { number: number } | null } | null };
      for (const r of (srs ?? []) as unknown as Row[]) {
        if (!r.enrolments?.student_id) continue;
        const res = await dispatchNotification(ctx, {
          userId: r.enrolments.student_id,
          templateKey: "result_published",
          vars: { semester: r.batch_semesters?.semesters?.number ?? "", sgpa: r.sgpa ?? "-" },
          link: "/student/results",
          dedupe: { batch_semester_id: input.batch_semester_id },
        });
        if (!res.skipped) notified++;
      }
    }
    await logSystem(ctx, publish ? "results.published" : "results.processed", "batch_semester", input.batch_semester_id, { processed, promoted, notified });
    return { processed: processed as number, published: publish, promoted, notified };
  });
}
