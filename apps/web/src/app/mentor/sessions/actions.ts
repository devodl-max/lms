"use server";
import { redirect } from "next/navigation";
import { istLocalToIso } from "@/lib/timetable";
import { istDayKey } from "@/lib/utils";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getAdapters } from "@/lib/adapters-safe";
import { notifyUsers } from "@/lib/notify";
import { getLearners, chatRoom } from "@/lib/mentor";
import { fmtDateTime } from "@/lib/utils";
import type { Json } from "@/lib/db/types";

const schema = z.object({
  title: z.string().trim().min(3, "Give the session a title").max(120),
  startsAt: z.string().transform((s) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s) ? istLocalToIso(s) : s)).refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).getTime() > Date.now() - 60_000, "Pick a future date and time"),
  duration: z.coerce.number().int().min(15).max(240),
  agenda: z.string().trim().max(1000).optional(),
});

/**
 * Schedule a mentor session: Teams meeting via the meetings adapter → academic_calendar entry per learner batch
 * (event_type "mentor_session") → group-chat post with the link → notification to every learner (+ the mentor's own
 * record, which the sessions list reads).
 */
export async function scheduleSession(formData: FormData) {
  const user = await requireRole("mentor");
  const parsed = schema.safeParse({ title: formData.get("title"), startsAt: formData.get("startsAt"), duration: formData.get("duration"), agenda: formData.get("agenda") });
  if (!parsed.success) redirect(`/mentor/sessions?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Invalid input")}`);
  const { title, startsAt, duration, agenda } = parsed.data;
  const learners = await getLearners(user.id);
  const starts = new Date(startsAt);
  const ends = new Date(starts.getTime() + duration * 60_000);
  const admin = createAdminClient();

  // 1. Teams meeting (mock returns a teams.microsoft.com link)
  const adapters = await getAdapters();
  let meeting: { meetingId: string; joinUrl: string };
  try {
    meeting = await adapters.meetings.createMeeting({ subject: `Mentor session · ${title}`, startsAt: starts.toISOString(), endsAt: ends.toISOString(), coOrganizerEmail: user.email ?? undefined, sessionId: `mentor-${user.id}-${starts.getTime()}`, participants: learners.filter((l) => l.email).map((l) => ({ email: l.email!, name: l.full_name })) });
  } catch (e) {
    redirect(`/mentor/sessions?error=${encodeURIComponent("Could not create the Teams meeting: " + (e as Error).message)}`);
  }

  // 2. Calendar entries (one per distinct learner batch) so the session shows on learners' calendars
  const batches = [...new Set(learners.map((l) => l.enrolment?.batch_id).filter((b): b is string => !!b))];
  const calTitle = `${title} · ${starts.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST · Mentor: ${user.full_name}`;
  const date = istDayKey(starts);
  const { data: cal } = batches.length
    ? await admin.from("academic_calendar").insert(batches.map((batch_id) => ({ batch_id, event_type: "mentor_session", title: calTitle, date, notify_before_days: 1 }))).select("id")
    : { data: [] as { id: string }[] };

  // 3. Post in the group chat
  await admin.from("chat_messages").insert({ room: chatRoom(user.id), sender_id: user.id, body: `📅 Mentor session: ${title}\n${fmtDateTime(starts)} (${duration} min)${agenda ? `\nAgenda: ${agenda}` : ""}\nJoin: ${meeting.joinUrl}` });

  // 4. Notify learners (dashboard + email/SMS per template) and record the mentor's own session entry
  await notifyUsers(learners.map((l) => l.id), { templateKey: "mentor_session", vars: { title, mentor: user.full_name, when: fmtDateTime(starts), duration, join_url: meeting.joinUrl, body: `${title} with ${user.full_name} on ${fmtDateTime(starts)}. Join: ${meeting.joinUrl}` }, link: meeting.joinUrl });
  await admin.from("notifications").insert({ user_id: user.id, type: "mentor_session", title: `Scheduled: ${title}`, body: `${fmtDateTime(starts)} · ${learners.length} learners invited`, link: meeting.joinUrl, read_at: new Date().toISOString(), payload: { title, starts_at: starts.toISOString(), ends_at: ends.toISOString(), join_url: meeting.joinUrl, meeting_id: meeting.meetingId, learners: learners.length, agenda: agenda ?? "", calendar_ids: (cal ?? []).map((c) => c.id) } as Json });
  await logActivity("mentor.session_scheduled", "meeting", meeting.meetingId, { title, starts_at: starts.toISOString(), learners: learners.length });
  revalidatePath("/mentor");
  redirect("/mentor/sessions?scheduled=1");
}
