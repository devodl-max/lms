"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubject, fail, okay, requireFaculty, type ActionResult } from "@/lib/faculty/guard";
import { meetingRecording, meetingAttendance, loadAdapters } from "@/lib/faculty/adapters";
import { notifyUsers } from "@/lib/faculty/notify";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as Error).message); }
};
const uuid = z.string().uuid();

async function mySession(id: string) {
  const user = await requireFaculty();
  const supabase = await createClient();
  const { data } = await supabase.from("sessions").select("*").eq("id", id).maybeSingle();
  if (!data) throw new Error("Session not found");
  if (data.faculty_id !== user.id && !user.roles.includes("super_admin")) throw new Error("Not your session");
  return { session: data, user, supabase };
}
const revalidate = (id: string) => { revalidatePath("/faculty/sessions"); revalidatePath(`/faculty/sessions/${id}`); revalidatePath(`/faculty/sessions/${id}/attendance`); revalidatePath("/faculty"); };

/** Replace the Teams link with a custom Meet / Zoom / other URL. */
export async function replaceLink(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, provider: z.enum(["teams", "meet", "zoom", "custom"]), join_url: z.string().url() }).parse(input);
    const { supabase } = await mySession(p.id);
    const { error } = await supabase.from("sessions").update({ provider: p.provider, join_url: p.join_url }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("session.update", "session", p.id, { provider: p.provider, link: "replaced" });
    revalidate(p.id);
    return okay();
  });
}

export async function attachRecording(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, recording_url: z.string().url().nullable() }).parse(input);
    const { supabase } = await mySession(p.id);
    const { error } = await supabase.from("sessions").update({ recording_url: p.recording_url }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("session.update", "session", p.id, { recording: p.recording_url ? "attached" : "removed" });
    revalidate(p.id);
    return okay();
  });
}

/** Fetch the recording link from the meetings adapter (Teams/Graph or mock). */
export async function fetchRecording(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    const { session, supabase } = await mySession(p.id);
    const url = await meetingRecording(session.teams_meeting_id ?? session.id);
    if (!url) return fail("Recording not available yet");
    const { error } = await supabase.from("sessions").update({ recording_url: url }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("session.update", "session", p.id, { recording: "fetched" });
    revalidate(p.id);
    return okay({ url });
  });
}

export async function setSessionStatus(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, status: z.enum(["scheduled", "live", "completed", "cancelled"]) }).parse(input);
    const { session, supabase } = await mySession(p.id);
    const { error } = await supabase.from("sessions").update({ status: p.status }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("session.update", "session", p.id, { status: p.status });
    if (p.status === "cancelled") {
      const { data: bs } = await supabase.from("batch_semesters").select("batch_id").eq("id", session.batch_semester_id).maybeSingle();
      if (bs) {
        const { data: students } = await supabase.from("enrolments").select("student_id").eq("batch_id", bs.batch_id).limit(2000);
        await notifyUsers((students ?? []).map((s) => s.student_id), { type: "class_cancelled", title: `Class cancelled: ${session.title ?? "Live session"}`, body: `The session on ${new Date(session.starts_at).toLocaleString("en-IN")} has been cancelled.`, link: "/student/sessions", channels: ["dashboard", "sms"] });
      }
    }
    revalidate(p.id);
    return okay();
  });
}

/** Manual attendance (source = 'manual'); overrides any synced rows. */
export async function markAttendance(input: unknown) {
  return wrap(async () => {
    const p = z.object({ session_id: uuid, rows: z.array(z.object({ student_id: uuid, present: z.boolean(), duration_minutes: z.coerce.number().int().min(0).max(600).default(0) })).min(1).max(2000) }).parse(input);
    const { supabase } = await mySession(p.session_id);
    const rows = p.rows.map((r) => ({ session_id: p.session_id, student_id: r.student_id, present: r.present, duration_minutes: r.duration_minutes, source: "manual" }));
    const { error } = await supabase.from("attendance").upsert(rows, { onConflict: "session_id,student_id" });
    if (error) return fail(error.message);
    await supabase.from("sessions").update({ attendance_synced_at: new Date().toISOString() }).eq("id", p.session_id);
    await logActivity("attendance.manual", "session", p.session_id, { count: rows.length, present: rows.filter((r) => r.present).length });
    revalidate(p.session_id);
    return okay({ saved: rows.length });
  });
}

/** Pull the Teams attendance report via the meetings adapter and upsert rows (source teams_report). */
export async function syncAttendance(input: unknown) {
  return wrap(async () => {
    const p = z.object({ session_id: uuid }).parse(input);
    const { session, supabase } = await mySession(p.session_id);
    const report = await meetingAttendance(session.teams_meeting_id ?? session.id);
    if (report.length === 0) return fail("No attendance report available from the meeting provider");
    const emails = report.map((r) => r.email.toLowerCase());
    const { data: profiles } = await supabase.from("profiles").select("id, email").in("email", emails);
    const byEmail = new Map((profiles ?? []).map((pr) => [pr.email?.toLowerCase() ?? "", pr.id]));
    const rows = report.flatMap((r) => { const id = byEmail.get(r.email.toLowerCase()); return id ? [{ session_id: p.session_id, student_id: id, joined_at: r.joinedAt, left_at: r.leftAt, duration_minutes: r.durationMinutes, present: r.durationMinutes >= 10, source: "teams_report" }] : []; });
    if (rows.length) await supabase.from("attendance").upsert(rows, { onConflict: "session_id,student_id" });
    await supabase.from("sessions").update({ attendance_synced_at: new Date().toISOString() }).eq("id", p.session_id);
    await logActivity("attendance.sync", "session", p.session_id, { matched: rows.length, reported: report.length });
    revalidate(p.session_id);
    return okay({ matched: rows.length, reported: report.length });
  });
}

export async function postSessionChat(input: unknown) {
  return wrap(async () => {
    const p = z.object({ session_id: uuid, message: z.string().min(1).max(2000) }).parse(input);
    const user = await requireFaculty();
    const supabase = await createClient();
    const { error } = await supabase.from("session_chat").insert({ session_id: p.session_id, user_id: user.id, message: p.message.trim() });
    if (error) return fail(error.message);
    revalidatePath(`/faculty/sessions/${p.session_id}`);
    return okay();
  });
}

/** Guest / expert webinar session. Faculty has no insert policy on sessions, so this uses the admin client after checking subject assignment. */
export async function createGuestSession(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: uuid, batch_semester_id: uuid, title: z.string().min(3).max(200), guest_name: z.string().min(2).max(120), starts_at: z.string().datetime({ offset: true }), ends_at: z.string().datetime({ offset: true }), provider: z.enum(["teams", "meet", "zoom", "custom"]).default("teams"), join_url: z.string().url().optional().or(z.literal("")), audio_only: z.boolean().default(false) }).parse(input);
    const user = await requireFaculty(); await assertSubject(p.subject_id);
    if (new Date(p.ends_at) <= new Date(p.starts_at)) return fail("End must be after start");
    const supabase = await createClient();
    const { data: bs } = await supabase.from("batch_semesters").select("id, batch_id").eq("id", p.batch_semester_id).maybeSingle();
    if (!bs) return fail("Batch semester not found");
    const admin = createAdminClient();
    const { data, error } = await admin.from("sessions").insert({ batch_semester_id: p.batch_semester_id, subject_id: p.subject_id, faculty_id: user.id, title: p.title, starts_at: p.starts_at, ends_at: p.ends_at, provider: p.provider, join_url: p.join_url || null, audio_only: p.audio_only, is_guest_session: true, guest_name: p.guest_name, status: "scheduled" }).select("id").single();
    if (error) return fail(error.message);
    // Create a Teams meeting through the adapter when no custom link was supplied.
    if (!p.join_url && p.provider === "teams") {
      try {
        const a = await loadAdapters();
        if (a?.meetings) {
          const m = await a.meetings.createMeeting({ subject: `${p.title} — ${p.guest_name}`, startsAt: p.starts_at, endsAt: p.ends_at, coOrganizerEmail: user.email ?? undefined, sessionId: data.id });
          await admin.from("sessions").update({ join_url: m.joinUrl, teams_meeting_id: m.meetingId }).eq("id", data.id);
        }
      } catch (e) { console.warn("[faculty] meeting creation failed", (e as Error).message); }
    }
    const { data: students } = await supabase.from("enrolments").select("student_id").eq("batch_id", bs.batch_id).limit(2000);
    await notifyUsers((students ?? []).map((s) => s.student_id), { type: "guest_session", title: `Expert session: ${p.title}`, body: `${p.guest_name} · ${new Date(p.starts_at).toLocaleString("en-IN")}`, link: "/student/sessions", channels: ["dashboard", "email"] });
    await logActivity("session.update", "session", data.id, { guest: true, guest_name: p.guest_name });
    revalidate(data.id);
    return okay({ id: data.id });
  });
}
