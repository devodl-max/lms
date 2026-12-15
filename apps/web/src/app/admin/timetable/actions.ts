"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { addDays, addMinutes, differenceInMinutes } from "date-fns";
import { logActivity } from "@/lib/auth";
import { adminCtx, fail, ok, type ActionResult } from "../_components/p1-lib";
import { notifyUsers } from "@/lib/notify";
import { fmtDateTime } from "@/lib/utils";
import { gridOverlaps, facultyGridClashes, istLocalToIso, moveToIstDate, type GridSlot } from "@/lib/timetable";

type Db = Awaited<ReturnType<typeof adminCtx>>["db"];
const KIND: Record<string, string> = { holiday: "holiday", faculty: "faculty busy", batch: "batch busy" };

/** Clashes for a proposed time: same batch, same faculty elsewhere, or a holiday (see migration 0015). */
async function conflictsFor(db: Db, sessionId: string, startsAt: string, endsAt: string, facultyId?: string | null, ignore: Set<string> = new Set()) {
  const { data } = await db.rpc("session_conflicts", { p_session_id: sessionId, p_starts: startsAt, p_ends: endsAt, p_faculty_id: facultyId ?? undefined });
  return (data ?? []).filter((c) => !c.other_session_id || !ignore.has(c.other_session_id));
}

type Change = { sessionId: string; key: "class_rescheduled" | "class_cancelled"; subject: string; oldStart: string; newStart?: string; reason?: string };

/**
 * Tell every active learner of the affected batches — one message per learner per action (a bulk move of
 * 20 classes is one notice listing them, not 20). Runs after the response so the admin never waits on email/SMS.
 */
async function sendNotices(db: Db, changes: Change[]) {
  if (!changes.length) return 0;
  const { data: rows } = await db.from("sessions").select("id, batch_semesters!inner(batch_id)").in("id", changes.map((c) => c.sessionId));
  const batchOf = new Map((rows ?? []).map((r) => [r.id, (r.batch_semesters as unknown as { batch_id: string }).batch_id] as const));
  const batchIds = Array.from(new Set(batchOf.values()));
  const { data: enr } = batchIds.length ? await db.from("enrolments").select("student_id, batch_id").in("batch_id", batchIds).eq("status", "ACTIVE") : { data: [] as { student_id: string; batch_id: string }[] };
  let sent = 0;
  for (const batchId of batchIds) {
    const mine = changes.filter((c) => batchOf.get(c.sessionId) === batchId).sort((a, b) => a.oldStart.localeCompare(b.oldStart));
    const learners = (enr ?? []).filter((e) => e.batch_id === batchId).map((e) => e.student_id);
    if (!mine.length || !learners.length) continue;
    const one = mine.length === 1 ? mine[0] : null;
    const line = (c: Change) => fmtDateTime(c.oldStart) + (c.newStart ? " → " + fmtDateTime(c.newStart) : "") + " · " + c.subject;
    sent += await notifyUsers(learners, {
      templateKey: mine[0].key,
      vars: one
        ? { subject: one.subject, old_when: fmtDateTime(one.oldStart), new_when: one.newStart ? fmtDateTime(one.newStart) : "", reason: one.reason ? "Reason: " + one.reason : "" }
        : { subject: mine.length + " classes", old_when: "\n" + mine.slice(0, 15).map(line).join("\n") + (mine.length > 15 ? "\n…and " + (mine.length - 15) + " more" : ""), new_when: "see Live classes for each new time", reason: mine[0].reason ? "Reason: " + mine[0].reason : "" },
      link: "/student/classes",
    });
  }
  return sent;
}
function noticeLearners(db: Db, changes: Change[]) {
  if (!changes.length) return;
  after(async () => {
    const n = await sendNotices(db, changes).catch((e) => { console.warn("[timetable] notices failed", (e as Error).message); return 0; });
    await logActivity("admin.sessions.notices_sent", "session", undefined, { changes: changes.length, notified: n }).catch(() => undefined);
  });
}

const uuid = z.string().uuid();
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");

const slotSchema = z.object({
  day: z.number().int().min(1).max(7),
  start: hhmm,
  end: hhmm,
  subject_id: uuid,
  faculty_id: uuid.nullable().optional(),
  provider: z.enum(["teams", "meet", "zoom", "custom"]).default("teams"),
  audio_only: z.boolean().default(false),
});
type Slot = z.infer<typeof slotSchema>;

function revalidate() {
  revalidatePath("/admin/timetable");
  revalidatePath("/admin");
}

/* ---------------- Weekly grid ---------------- */
const gridSchema = z.object({ batchSemesterId: uuid, slots: z.array(slotSchema).max(200) });
export async function saveWeeklyGrid(input: z.infer<typeof gridSchema>): Promise<ActionResult> {
  const parsed = gridSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid grid");
  const { db } = await adminCtx();
  for (const s of parsed.data.slots) if (s.start >= s.end) return fail(`Slot on day ${s.day} ends before it starts (${s.start}–${s.end})`);
  const overlaps = gridOverlaps(parsed.data.slots as GridSlot[]);
  if (overlaps.length) return fail("Two classes at the same time — " + overlaps.slice(0, 3).join("; "));
  // The same faculty member in another batch's grid that runs over the same dates.
  const { data: me } = await db.from("batch_semesters").select("start_date, end_date").eq("id", parsed.data.batchSemesterId).single();
  if (me) {
    const { data: others } = await db.from("timetable_templates").select("weekly_grid, batch_semesters!inner(id, start_date, end_date, batches!inner(intake_label, programs!inner(code)))").neq("batch_semester_id", parsed.data.batchSemesterId);
    const live = (others ?? [])
      .map((o) => ({ o, bs: o.batch_semesters as unknown as { start_date: string; end_date: string; batches: { intake_label: string; programs: { code: string } } } }))
      .filter(({ bs }) => bs.start_date <= me.end_date && bs.end_date >= me.start_date)
      .map(({ o, bs }) => ({ label: bs.batches.programs.code + " " + bs.batches.intake_label, slots: (Array.isArray(o.weekly_grid) ? o.weekly_grid : []) as GridSlot[] }));
    const clashes = facultyGridClashes(parsed.data.slots as GridSlot[], live);
    if (clashes.length) return fail("Faculty double-booked — " + clashes.slice(0, 3).join("; "));
  }
  const { error } = await db.from("timetable_templates").upsert({ batch_semester_id: parsed.data.batchSemesterId, weekly_grid: parsed.data.slots as never, updated_at: new Date().toISOString() }, { onConflict: "batch_semester_id" });
  if (error) return fail(error.message);
  await logActivity("admin.timetable.save", "batch_semester", parsed.data.batchSemesterId, { slots: parsed.data.slots.length });
  revalidate();
  return ok(undefined, `Weekly grid saved (${parsed.data.slots.length} slot(s))`);
}

/* ---------------- Generate sessions ---------------- */
export async function generateSessionsAction(input: { batchSemesterId: string }): Promise<ActionResult<{ created: number }>> {
  if (!uuid.safeParse(input.batchSemesterId).success) return fail("Invalid");
  const { db } = await adminCtx();
  const { data: tpl } = await db.from("timetable_templates").select("weekly_grid").eq("batch_semester_id", input.batchSemesterId).maybeSingle();
  if (!tpl || !Array.isArray(tpl.weekly_grid) || tpl.weekly_grid.length === 0) return fail("Save a weekly grid with at least one slot first");
  const { data, error } = await db.rpc("generate_sessions", { p_batch_semester_id: input.batchSemesterId });
  if (error) return fail(error.message);
  await logActivity("admin.sessions.generate", "batch_semester", input.batchSemesterId, { created: data });
  revalidate();
  return ok({ created: data ?? 0 }, `${data ?? 0} session(s) created (holidays skipped, existing kept)`);
}

/* ---------------- Bulk reschedule ---------------- */
const reschedSchema = z.object({ ids: z.array(uuid).min(1).max(500), mode: z.enum(["shift", "move"]), days: z.coerce.number().int().min(-365).max(365).optional(), minutes: z.coerce.number().int().min(-1440).max(1440).optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), reason: z.string().max(300).optional().default(""), allowConflicts: z.boolean().optional().default(false) });
export async function rescheduleSessions(input: z.infer<typeof reschedSchema>): Promise<ActionResult<{ updated: number }>> {
  const parsed = reschedSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { db } = await adminCtx();
  const d = parsed.data;
  if (d.mode === "shift" && !d.days && !d.minutes) return fail("Enter days and/or minutes to shift by");
  if (d.mode === "move" && !d.date) return fail("Pick a target date");
  const { data: sessions } = await db.from("sessions").select("id, starts_at, ends_at, teams_meeting_id, title, faculty_id").in("id", d.ids).neq("status", "cancelled");
  // Work out every new time first (IST-correct), then check clashes before changing anything.
  const plan = (sessions ?? []).map((s) => {
    const dur = differenceInMinutes(new Date(s.ends_at), new Date(s.starts_at));
    const start = d.mode === "shift" ? addMinutes(addDays(new Date(s.starts_at), d.days ?? 0), d.minutes ?? 0) : new Date(moveToIstDate(s.starts_at, d.date as string));
    return { s, start, end: addMinutes(start, dur) };
  });
  if (!d.allowConflicts) {
    const moving = new Set(plan.map((p) => p.s.id));
    const found: string[] = [];
    for (const p of plan) {
      const c = await conflictsFor(db, p.s.id, p.start.toISOString(), p.end.toISOString(), p.s.faculty_id, moving);
      c.forEach((x) => found.push(fmtDateTime(p.start) + ": " + (KIND[x.kind] ?? x.kind) + " – " + x.detail));
      if (found.length >= 5) break;
    }
    if (found.length) return fail("Not moved — clash: " + found.slice(0, 5).join("; ") + ". Choose another time or allow clashes.");
  }
  let updated = 0;
  const changes: Parameters<typeof noticeLearners>[1] = [];
  let meetings: Awaited<ReturnType<typeof import("@ssu/adapters").getAdapter<"meetings">>> | null = null;
  try { const { getAdapter } = await import("@ssu/adapters"); meetings = getAdapter("meetings"); } catch { meetings = null; }
  for (const { s, start, end } of plan) {
    const { error } = await db.from("sessions").update({ starts_at: start.toISOString(), ends_at: end.toISOString() }).eq("id", s.id);
    if (!error) {
      updated++;
      changes.push({ sessionId: s.id, key: "class_rescheduled", subject: s.title ?? "Live class", oldStart: s.starts_at, newStart: start.toISOString(), reason: d.reason });
      if (s.teams_meeting_id && meetings) { try { await meetings.updateMeeting(s.teams_meeting_id, { startsAt: start.toISOString(), endsAt: end.toISOString() }); } catch (e) { console.warn("[meetings] update failed", (e as Error).message); } }
    }
  }
  noticeLearners(db, changes);
  await logActivity("admin.sessions.reschedule", "session", undefined, { count: updated, mode: d.mode, days: d.days, minutes: d.minutes, date: d.date, reason: d.reason, allow_conflicts: d.allowConflicts });
  revalidate();
  return ok({ updated }, updated + " session(s) rescheduled · learners notified");
}

/* ---------------- Cancel ---------------- */
const cancelSchema = z.object({ ids: z.array(uuid).min(1).max(500), reason: z.string().max(300).optional().default("") });
export async function cancelSessions(input: z.infer<typeof cancelSchema>): Promise<ActionResult<{ cancelled: number }>> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return fail("Select sessions to cancel");
  const { db } = await adminCtx();
  const { data: rows } = await db.from("sessions").select("id, teams_meeting_id, title, starts_at, ends_at").in("id", parsed.data.ids).neq("status", "cancelled");
  const ids = (rows ?? []).map((r) => r.id);
  if (!ids.length) return fail("Nothing to cancel");
  const { error } = await db.from("sessions").update({ status: "cancelled" }).in("id", ids);
  if (error) return fail(error.message);
  try {
    const { getAdapter } = await import("@ssu/adapters");
    const meetings = getAdapter("meetings");
    for (const r of rows ?? []) if (r.teams_meeting_id) await meetings.cancelMeeting(r.teams_meeting_id).catch(() => undefined);
  } catch { /* adapters unavailable: nothing to cancel remotely */ }
  // Only classes still ahead are worth a notice.
  noticeLearners(db, (rows ?? []).filter((r) => new Date(r.ends_at) > new Date()).map((r) => ({ sessionId: r.id, key: "class_cancelled" as const, subject: r.title ?? "Live class", oldStart: r.starts_at, reason: parsed.data.reason })));
  await logActivity("admin.sessions.cancel", "session", undefined, { count: ids.length, reason: parsed.data.reason });
  revalidate();
  return ok({ cancelled: ids.length }, `${ids.length} session(s) cancelled`);
}

/* ---------------- Create meetings (Teams) ---------------- */
export async function createMeetingsForSessions(input: { batchSemesterId?: string; ids?: string[] }): Promise<ActionResult<{ created: number }>> {
  const { db } = await adminCtx();
  let q = db.from("sessions").select("id, title, starts_at, ends_at, faculty_id, provider, profiles:faculty_id(email)").is("join_url", null).eq("status", "scheduled").limit(300);
  if (input.ids?.length) q = q.in("id", input.ids.filter((i) => uuid.safeParse(i).success));
  else if (input.batchSemesterId && uuid.safeParse(input.batchSemesterId).success) q = q.eq("batch_semester_id", input.batchSemesterId);
  else return fail("Nothing selected");
  const { data: sessions, error } = await q;
  if (error) return fail(error.message);
  if (!sessions?.length) return ok({ created: 0 }, "All selected sessions already have a join link");
  let created = 0;
  let meetings: Awaited<ReturnType<typeof import("@ssu/adapters").getAdapter<"meetings">>> | null = null;
  try { const { getAdapter } = await import("@ssu/adapters"); meetings = getAdapter("meetings"); } catch { meetings = null; }
  for (const s of sessions) {
    const faculty = s.profiles as unknown as { email: string | null } | null;
    try {
      if (meetings) {
        const m = await meetings.createMeeting({ subject: s.title ?? "Live class", startsAt: s.starts_at, endsAt: s.ends_at, sessionId: s.id, coOrganizerEmail: faculty?.email ?? undefined, recordAutomatically: true });
        await db.from("sessions").update({ join_url: m.joinUrl, teams_meeting_id: m.meetingId, provider: "teams" }).eq("id", s.id);
      } else {
        const id = `mtg_${s.id.slice(0, 8)}`;
        console.info(`[meetings:fallback] created ${id} for session ${s.id}`);
        await db.from("sessions").update({ join_url: `https://teams.microsoft.com/l/meetup-join/mock/${id}`, teams_meeting_id: id }).eq("id", s.id);
      }
      created++;
    } catch (e) {
      console.warn("[meetings] create failed for", s.id, (e as Error).message);
    }
  }
  await logActivity("admin.sessions.create_meetings", "batch_semester", input.batchSemesterId, { created, requested: sessions.length });
  revalidate();
  return ok({ created }, `${created} meeting link(s) created`);
}

/* ---------------- Single session edit ---------------- */
const editSchema = z.object({ id: uuid, title: z.string().trim().max(160).optional(), faculty_id: uuid.nullable().optional(), starts_at: z.string().min(10), ends_at: z.string().min(10), allowConflicts: z.boolean().optional().default(false), provider: z.enum(["teams", "meet", "zoom", "custom"]).optional(), join_url: z.string().max(500).optional(), audio_only: z.boolean().optional() });
export async function updateSession(input: z.infer<typeof editSchema>): Promise<ActionResult> {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { db } = await adminCtx();
  const d = parsed.data;
  // datetime-local values from the dialog are IST wall-clock times.
  const starts = new Date(istLocalToIso(d.starts_at)), ends = new Date(istLocalToIso(d.ends_at));
  if (!(starts < ends)) return fail("End must be after start");
  const { data: before } = await db.from("sessions").select("starts_at, title").eq("id", d.id).single();
  if (!d.allowConflicts) {
    const c = await conflictsFor(db, d.id, starts.toISOString(), ends.toISOString(), d.faculty_id);
    if (c.length) return fail("Clash: " + c.map((x) => (KIND[x.kind] ?? x.kind) + " – " + x.detail).join("; ") + ". Choose another time or allow clashes.");
  }
  const { error } = await db.from("sessions").update({ title: d.title || null, faculty_id: d.faculty_id ?? null, starts_at: starts.toISOString(), ends_at: ends.toISOString(), ...(d.provider ? { provider: d.provider } : {}), ...(d.join_url !== undefined ? { join_url: d.join_url || null } : {}), ...(d.audio_only !== undefined ? { audio_only: d.audio_only } : {}) }).eq("id", d.id);
  if (error) return fail(error.message);
  if (before && new Date(before.starts_at).getTime() !== starts.getTime()) {
    noticeLearners(db, [{ sessionId: d.id, key: "class_rescheduled", subject: d.title || before.title || "Live class", oldStart: before.starts_at, newStart: starts.toISOString() }]);
  }
  await logActivity("admin.session.update", "session", d.id, { starts_at: starts.toISOString(), allow_conflicts: d.allowConflicts });
  revalidate();
  return ok(undefined, "Session updated");
}
