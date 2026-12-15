import { dispatchNotification } from "./notify-core";
import { ACTIVE_STUDENT_STATUSES, addMs, DAY, logSystem, nowOf, runTimed, type JobContext, type JobResult } from "./types";

interface RiskResult {
  score: number;
  level: "low" | "medium" | "high";
  reasons: string[];
}

/**
 * jobs-dropout-risk (weekly): scores every active student with `dropout_risk(student_id)`,
 * stores the map in platform_settings.risk_snapshot and alerts the mentor (once per 7 days) for 'high'.
 */
export async function dropoutRiskJob(ctx: JobContext): Promise<JobResult> {
  return runTimed("dropout-risk", async () => {
    const now = nowOf(ctx);
    const { data, error } = await ctx.db
      .from("enrolments")
      .select("student_id, enrolment_id, batch_id, profiles:student_id(full_name, email)")
      .in("status", [...ACTIVE_STUDENT_STATUSES]);
    if (error) throw new Error(error.message);
    type Row = { student_id: string; enrolment_id: string; batch_id: string; profiles: { full_name: string; email: string | null } | null };
    const rows = (data ?? []) as unknown as Row[];
    const seen = new Set<string>();
    const snapshot: Record<string, RiskResult & { enrolment_id: string; name: string }> = {};
    const levels = { low: 0, medium: 0, high: 0 };
    let alerts = 0;
    let alertsSkipped = 0;

    const { data: mentors } = await ctx.db.from("mentor_assignments").select("mentor_id, student_id").eq("active", true);
    const mentorOf = new Map(((mentors ?? []) as { mentor_id: string; student_id: string }[]).map((m) => [m.student_id, m.mentor_id]));
    const weekAgo = addMs(now, -7 * DAY).toISOString();

    for (const r of rows) {
      if (seen.has(r.student_id)) continue;
      seen.add(r.student_id);
      const { data: risk, error: rErr } = await ctx.db.rpc("dropout_risk", { p_student_id: r.student_id });
      if (rErr) throw new Error(rErr.message);
      const res = risk as RiskResult;
      levels[res.level]++;
      snapshot[r.student_id] = { ...res, enrolment_id: r.enrolment_id, name: r.profiles?.full_name ?? "" };
      if (res.level !== "high") continue;
      const mentorId = mentorOf.get(r.student_id);
      if (!mentorId) continue;
      const { data: recent } = await ctx.db
        .from("notifications")
        .select("id")
        .eq("user_id", mentorId)
        .eq("type", "dropout_risk")
        .contains("payload", { student_id: r.student_id })
        .gte("created_at", weekAgo)
        .limit(1);
      if (recent && recent.length) {
        alertsSkipped++;
        continue;
      }
      await dispatchNotification(ctx, {
        userId: mentorId,
        templateKey: "dropout_risk",
        vars: { name: r.profiles?.full_name ?? r.enrolment_id, enrolment_id: r.enrolment_id, score: res.score, reasons: res.reasons.join("; ") },
        link: `/mentor/learners/${r.student_id}`,
        payload: { student_id: r.student_id, score: res.score, level: res.level, reasons: res.reasons },
        fallback: {
          title: "At-risk student - {{name}}",
          body: "{{name}} ({{enrolment_id}}) has a dropout-risk score of {{score}}/100: {{reasons}}. Please reach out this week.",
          sms: "SSU: {{name}} flagged high dropout risk ({{score}}). Please follow up.",
        },
        channels: ["dashboard", "email"],
      });
      alerts++;
    }

    const { error: sErr } = await ctx.db.from("platform_settings").upsert(
      { key: "risk_snapshot", value: { computed_at: now.toISOString(), counts: levels, students: snapshot }, updated_at: now.toISOString() },
      { onConflict: "key" },
    );
    if (sErr) throw new Error(sErr.message);
    await logSystem(ctx, "job.dropout_risk", "platform_settings", "risk_snapshot", { scored: seen.size, ...levels, alerts });
    return { scored: seen.size, ...levels, alerts, alerts_skipped: alertsSkipped };
  });
}
