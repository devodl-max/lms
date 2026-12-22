import { dispatchNotification } from "./notify-core";
import { ACTIVE_STUDENT_STATUSES, addMs, DAY, fmtIST, HOUR, MIN, nowOf, runTimed, type JobContext, type JobResult } from "./types";

interface SessionRow {
  id: string;
  title: string | null;
  starts_at: string;
  faculty_id: string | null;
  subject_id: string;
  subjects: { name: string } | null;
  batch_semesters: { batch_id: string } | null;
}

async function batchStudents(ctx: JobContext, batchId: string): Promise<string[]> {
  const { data } = await ctx.db
    .from("enrolments")
    .select("student_id")
    .eq("batch_id", batchId)
    .in("status", [...ACTIVE_STUDENT_STATUSES]);
  return ((data ?? []) as { student_id: string }[]).map((r) => r.student_id);
}

async function programStudents(ctx: JobContext, programId: string, semesterNo?: number): Promise<string[]> {
  let q = ctx.db.from("enrolments").select("student_id, current_semester").eq("program_id", programId).in("status", [...ACTIVE_STUDENT_STATUSES]);
  if (semesterNo) q = q.eq("current_semester", semesterNo);
  const { data } = await q;
  return ((data ?? []) as { student_id: string }[]).map((r) => r.student_id);
}

/**
 * jobs-reminders (every 5 min):
 *  - live class reminders 24h and 15min before start (students of the batch + faculty)
 *  - assignment deadline reminders 24h before due_at
 *  - exam reminders 24h before starts_at for registered students
 * De-duplicated by notification type + payload keys {session_id|assignment_id|exam_id, window}.
 *
 * `daily: true` is for hosts that can only run the job once a day (Vercel Hobby): every class starting in the
 * next 24 hours gets one reminder saying how far away it is, and there is no 15-minute reminder. It uses the
 * same "24h" de-duplication key, so switching between the two schedules never sends a class reminder twice.
 */
export async function remindersJob(ctx: JobContext, opts: { daily?: boolean } = {}): Promise<JobResult> {
  return runTimed("reminders", async () => {
    const now = nowOf(ctx);
    const counts = { class_24h: 0, class_15m: 0, assignment_24h: 0, exam_24h: 0, skipped: 0 };
    const seenMemo = new Map<string, string[]>();
    const studentsOfBatch = async (batchId: string) => {
      if (!seenMemo.has(batchId)) seenMemo.set(batchId, await batchStudents(ctx, batchId));
      return seenMemo.get(batchId) ?? [];
    };
    const hoursAway = (startsAt: string) => {
      const h = Math.max(1, Math.round((new Date(startsAt).getTime() - now.getTime()) / HOUR));
      return h === 1 ? "about 1 hour" : `about ${h} hours`;
    };

    // ---- Live classes ----
    const windows: Array<{ key: "24h" | "15m"; from: Date; to: Date; when: string | null }> = opts.daily
      ? [{ key: "24h", from: now, to: addMs(now, 24 * HOUR), when: null }]
      : [
          { key: "24h", from: addMs(now, 23 * HOUR), to: addMs(now, 24 * HOUR), when: "24 hours" },
          { key: "15m", from: now, to: addMs(now, 15 * MIN), when: "15 minutes" },
        ];
    for (const w of windows) {
      const { data, error } = await ctx.db
        .from("sessions")
        .select("id, title, starts_at, faculty_id, subject_id, subjects(name), batch_semesters(batch_id)")
        .gt("starts_at", w.from.toISOString())
        .lte("starts_at", w.to.toISOString())
        .in("status", ["scheduled", "live"]);
      if (error) throw new Error(error.message);
      for (const s of (data ?? []) as unknown as SessionRow[]) {
        const batchId = s.batch_semesters?.batch_id;
        if (!batchId) continue;
        const recipients = new Set(await studentsOfBatch(batchId));
        if (s.faculty_id) recipients.add(s.faculty_id);
        const subject = s.title ?? s.subjects?.name ?? "Live class";
        const when = w.when ?? hoursAway(s.starts_at);
        for (const uid of recipients) {
          const r = await dispatchNotification(ctx, {
            userId: uid,
            templateKey: "class_reminder",
            vars: { when, subject, time: fmtIST(s.starts_at) },
            link: uid === s.faculty_id ? "/faculty/sessions" : "/student/classes",
            dedupe: { session_id: s.id, window: w.key },
            payload: { subject_id: s.subject_id, starts_at: s.starts_at },
            fallback: { title: `Live class in ${when} - ${subject}` },
          });
          if (r.skipped) counts.skipped++;
          else if (w.key === "24h") counts.class_24h++;
          else counts.class_15m++;
        }
      }
    }

    // ---- Assignment deadlines (24h) ----
    {
      const { data, error } = await ctx.db
        .from("assignments")
        .select("id, title, due_at, subject_id, subjects(program_id, name, semesters(number))")
        .gt("due_at", now.toISOString())
        .lte("due_at", addMs(now, DAY).toISOString());
      if (error) throw new Error(error.message);
      type ARow = { id: string; title: string; due_at: string; subject_id: string; subjects: { program_id: string; name: string; semesters: { number: number } | null } | null };
      for (const a of (data ?? []) as unknown as ARow[]) {
        if (!a.subjects) continue;
        const students = await programStudents(ctx, a.subjects.program_id, a.subjects.semesters?.number);
        // skip students who already submitted
        const { data: subs } = await ctx.db.from("submissions").select("student_id").eq("assignment_id", a.id);
        const done = new Set(((subs ?? []) as { student_id: string }[]).map((x) => x.student_id));
        for (const uid of students) {
          if (done.has(uid)) continue;
          const r = await dispatchNotification(ctx, {
            userId: uid,
            templateKey: "deadline_reminder",
            vars: { title: a.title, due: fmtIST(a.due_at) },
            link: `/student/assignments/${a.id}`,
            dedupe: { assignment_id: a.id, window: "24h" },
            fallback: { title: `Due soon - ${a.title}` },
          });
          if (r.skipped) counts.skipped++;
          else counts.assignment_24h++;
        }
      }
    }

    // ---- Exams (24h) for registered students ----
    {
      const { data, error } = await ctx.db
        .from("exams")
        .select("id, starts_at, subjects(name), exam_schedules(name), exam_registrations(student_id)")
        .gt("starts_at", now.toISOString())
        .lte("starts_at", addMs(now, DAY).toISOString());
      if (error) throw new Error(error.message);
      type ERow = { id: string; starts_at: string; subjects: { name: string } | null; exam_schedules: { name: string } | null; exam_registrations: { student_id: string }[] };
      for (const ex of (data ?? []) as unknown as ERow[]) {
        const title = `${ex.exam_schedules?.name ?? "Exam"}: ${ex.subjects?.name ?? ""}`.trim();
        for (const reg of ex.exam_registrations ?? []) {
          const r = await dispatchNotification(ctx, {
            userId: reg.student_id,
            templateKey: "deadline_reminder",
            vars: { title, due: fmtIST(ex.starts_at) },
            link: `/exam/${ex.id}`,
            dedupe: { exam_id: ex.id, window: "24h" },
            fallback: { title: `Exam tomorrow - ${title}` },
          });
          if (r.skipped) counts.skipped++;
          else counts.exam_24h++;
        }
      }
    }

    if (opts.daily) Object.assign(counts, await inactiveLearners(ctx, now));
    return counts;
  });
}

/**
 * Daily: tells each mentor about mentees who have not signed in for `inactive_days_threshold` days (default 7).
 * One alert per learner per week (deduplicated on the notification payload).
 */
async function inactiveLearners(ctx: JobContext, now: Date): Promise<{ inactive_alerts: number; inactive_skipped: number }> {
  const { data: setting } = await ctx.db.from("platform_settings").select("value").eq("key", "inactive_days_threshold").maybeSingle();
  const days = Math.max(1, Number(setting?.value ?? 7) || 7);
  const cutoff = addMs(now, -days * DAY).toISOString();
  const { data: assigns } = await ctx.db.from("mentor_assignments").select("mentor_id, student_id").eq("active", true);
  const mentorOf = new Map(((assigns ?? []) as { mentor_id: string; student_id: string }[]).map((a) => [a.student_id, a.mentor_id]));
  const ids = [...mentorOf.keys()];
  let sent = 0, skipped = 0;
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const [{ data: ppl }, { data: enr }] = await Promise.all([
      ctx.db.from("profiles").select("id, full_name, last_login_at, created_at").in("id", chunk).or(`last_login_at.is.null,last_login_at.lt.${cutoff}`),
      ctx.db.from("enrolments").select("student_id, enrolment_id").in("student_id", chunk).in("status", [...ACTIVE_STUDENT_STATUSES]),
    ]);
    const enrNo = new Map(((enr ?? []) as { student_id: string; enrolment_id: string }[]).map((e) => [e.student_id, e.enrolment_id]));
    for (const p of (ppl ?? []) as { id: string; full_name: string; last_login_at: string | null; created_at: string }[]) {
      if (!enrNo.has(p.id)) continue;
      const since = p.last_login_at ?? p.created_at;
      if (since > cutoff) continue;
      const away = Math.floor((now.getTime() - new Date(since).getTime()) / DAY);
      const r = await dispatchNotification(ctx, {
        userId: mentorOf.get(p.id)!,
        templateKey: "learner_inactive",
        vars: { name: p.full_name, enrolment_id: enrNo.get(p.id)!, days: away },
        link: `/mentor/learners/${p.id}`,
        dedupe: { student_id: p.id, week: Math.floor(now.getTime() / (7 * DAY)) },
        fallback: { title: "{{name}} has not signed in for {{days}} days" },
        channels: ["dashboard", "email"],
      });
      if (r.skipped) skipped++; else sent++;
    }
  }
  return { inactive_alerts: sent, inactive_skipped: skipped };
}
