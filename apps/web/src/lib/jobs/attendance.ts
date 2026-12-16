import { ACTIVE_STUDENT_STATUSES, addMs, chunk, logSystem, MIN, nowOf, runTimed, type AttendanceReportRow, type JobContext, type JobResult } from "./types";

interface SessionRow {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  teams_meeting_id: string | null;
  recording_url: string | null;
  batch_semesters: { batch_id: string } | null;
}

interface StudentRow {
  student_id: string;
  profiles: { email: string | null; full_name: string } | null;
}

/** Deterministic pseudo-random in [0,1) from a string, so mock attendance is stable across re-runs. */
function seeded(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 10000) / 10000;
}

/** Mock Teams attendance report: 70-95% of the batch present, realistic join/leave offsets. */
function mockReport(s: SessionRow, students: StudentRow[]): AttendanceReportRow[] {
  const presentRate = 0.7 + seeded(s.id) * 0.25;
  const start = new Date(s.starts_at).getTime();
  const end = new Date(s.ends_at).getTime();
  const len = Math.max(end - start, 10 * MIN);
  const rows: AttendanceReportRow[] = [];
  for (const st of students) {
    const r = seeded(s.id + st.student_id);
    if (r > presentRate) continue;
    const joinOffset = Math.floor(seeded("j" + s.id + st.student_id) * 8 * MIN);
    const leaveEarly = Math.floor(seeded("l" + s.id + st.student_id) * 5 * MIN);
    const joined = new Date(start + joinOffset);
    const left = new Date(end - leaveEarly);
    rows.push({
      email: st.profiles?.email ?? "",
      name: st.profiles?.full_name,
      joinedAt: joined.toISOString(),
      leftAt: left.toISOString(),
      durationMinutes: Math.max(1, Math.round((left.getTime() - joined.getTime()) / MIN)),
    });
  }
  void len;
  return rows;
}

/**
 * jobs-sync-attendance (hourly): sessions that have ended and have no attendance_synced_at.
 * Pulls the Teams attendance report (hook / mock), upserts `attendance` rows (absent rows for enrolled
 * students who never joined), marks the session completed, stamps attendance_synced_at and recording_url.
 */
export async function syncAttendanceJob(ctx: JobContext, opts: { limit?: number } = {}): Promise<JobResult> {
  return runTimed("sync-attendance", async () => {
    const now = nowOf(ctx);
    const { data, error } = await ctx.db
      .from("sessions")
      .select("id, starts_at, ends_at, status, teams_meeting_id, recording_url, batch_semesters(batch_id)")
      .is("attendance_synced_at", null)
      .neq("status", "cancelled")
      .lte("ends_at", addMs(now, -5 * MIN).toISOString())
      .order("ends_at", { ascending: false })
      .limit(opts.limit ?? 100);
    if (error) throw new Error(error.message);
    const sessions = (data ?? []) as unknown as SessionRow[];
    let synced = 0;
    let rowsWritten = 0;
    const failures: string[] = [];
    for (const s of sessions) {
      try {
        const batchId = s.batch_semesters?.batch_id;
        if (!batchId) continue;
        const { data: enr } = await ctx.db
          .from("enrolments")
          .select("student_id, profiles:student_id(email, full_name)")
          .eq("batch_id", batchId)
          .in("status", [...ACTIVE_STUDENT_STATUSES]);
        const students = (enr ?? []) as unknown as StudentRow[];
        let report: AttendanceReportRow[] | null = null;
        if (ctx.hooks?.getAttendanceReport && s.teams_meeting_id && !s.teams_meeting_id.startsWith("mock-")) {
          report = await ctx.hooks.getAttendanceReport(s.teams_meeting_id);
        }
        const mode = report ? "adapter" : "mock";
        if (!report) report = mockReport(s, students);
        const byEmail = new Map(report.filter((r) => r.email).map((r) => [r.email.toLowerCase(), r]));
        const rows = students.map((st) => {
          const rec = st.profiles?.email ? byEmail.get(st.profiles.email.toLowerCase()) : undefined;
          return {
            session_id: s.id,
            student_id: st.student_id,
            joined_at: rec?.joinedAt ?? null,
            left_at: rec?.leftAt ?? null,
            duration_minutes: rec?.durationMinutes ?? 0,
            present: !!rec,
            source: "teams_report",
          };
        });
        for (const part of chunk(rows, 500)) {
          const { error: upErr } = await ctx.db.from("attendance").upsert(part, { onConflict: "session_id,student_id" });
          if (upErr) throw new Error(upErr.message);
          rowsWritten += part.length;
        }
        let recording = s.recording_url;
        const realMeeting = !!(ctx.hooks?.getRecording && s.teams_meeting_id && !s.teams_meeting_id.startsWith("mock-"));
        if (!recording) {
          if (realMeeting) recording = (await ctx.hooks!.getRecording!(s.teams_meeting_id!).catch(() => ({ url: undefined }))).url ?? null;
          // Real Teams recordings can take hours to process; leave it empty and the catch-up below retries daily.
          else recording = `https://mock-recordings.ssu-online.local/sessions/${s.id}.mp4`;
        }
        const { error: sErr } = await ctx.db
          .from("sessions")
          .update({ attendance_synced_at: now.toISOString(), recording_url: recording, status: "completed" })
          .eq("id", s.id);
        if (sErr) throw new Error(sErr.message);
        synced++;
        await logSystem(ctx, "session.attendance_synced", "session", s.id, { present: rows.filter((r) => r.present).length, total: rows.length, mode });
      } catch (e) {
        failures.push(`${s.id}: ${String(e)}`);
      }
    }
    // Recording catch-up: finished Teams classes from the last 30 days that still have no recording
    // (also covers classes whose attendance report failed, e.g. before OnlineMeetingArtifact.Read.All is granted).
    let recordingsFound = 0;
    if (ctx.hooks?.getRecording) {
      const { data: pending } = await ctx.db
        .from("sessions")
        .select("id, teams_meeting_id")
        .is("recording_url", null)
        .not("teams_meeting_id", "is", null)
        .lte("ends_at", now.toISOString())
        .gte("ends_at", addMs(now, -30 * 24 * 60 * MIN).toISOString())
        .limit(200);
      for (const p of (pending ?? []) as { id: string; teams_meeting_id: string }[]) {
        if (p.teams_meeting_id.startsWith("mock-")) continue;
        const url = (await ctx.hooks.getRecording(p.teams_meeting_id).catch(() => ({ url: undefined }))).url;
        if (url) { await ctx.db.from("sessions").update({ recording_url: url }).eq("id", p.id); recordingsFound++; }
      }
    }
    return { scanned: sessions.length, synced, attendance_rows: rowsWritten, recordings_found: recordingsFound, failed: failures.length, failures: failures.slice(0, 10) };
  });
}
