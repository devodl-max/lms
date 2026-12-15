"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubject, fail, okay, requireFaculty, subjectStudentIds, type ActionResult } from "@/lib/faculty/guard";
import { notifyUsers } from "@/lib/faculty/notify";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as Error).message); }
};

export async function createAnnouncement(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: z.string().uuid(), title: z.string().min(3).max(200), body: z.string().min(3).max(10000), channels: z.array(z.enum(["dashboard", "email", "sms", "push"])).min(1), scheduled_at: z.string().datetime({ offset: true }).nullable().default(null) }).parse(input);
    const user = await requireFaculty(); await assertSubject(p.subject_id);
    const supabase = await createClient();
    const channels = [...new Set(["dashboard", ...p.channels])] as ("dashboard" | "email" | "sms" | "push")[];
    const sendNow = !p.scheduled_at || new Date(p.scheduled_at) <= new Date();
    const { data, error } = await supabase.from("announcements").insert({ title: p.title, body: p.body, scope: "subject", subject_id: p.subject_id, channels, scheduled_at: p.scheduled_at, sent_at: sendNow ? new Date().toISOString() : null, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    let delivered = 0;
    if (sendNow) {
      const students = await subjectStudentIds(p.subject_id);
      delivered = await notifyUsers(students, { type: "announcement", title: p.title, body: p.body.slice(0, 500), link: "/student/announcements", channels, payload: { announcement_id: data.id } });
    }
    await logActivity("announcement.create", "announcement", data.id, { subject_id: p.subject_id, channels, scheduled: !sendNow, delivered });
    revalidatePath("/faculty/announcements");
    return okay({ id: data.id, delivered, scheduled: !sendNow });
  });
}

/** Send a scheduled announcement now (also used by the list's "Send now" button). */
export async function sendAnnouncementNow(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: z.string().uuid() }).parse(input);
    await requireFaculty();
    const supabase = await createClient();
    const { data: a } = await supabase.from("announcements").select("*").eq("id", p.id).maybeSingle();
    if (!a?.subject_id) return fail("Announcement not found");
    await assertSubject(a.subject_id);
    if (a.sent_at) return fail("Already sent");
    const students = await subjectStudentIds(a.subject_id);
    const delivered = await notifyUsers(students, { type: "announcement", title: a.title, body: a.body.slice(0, 500), link: "/student/announcements", channels: a.channels, payload: { announcement_id: a.id } });
    await supabase.from("announcements").update({ sent_at: new Date().toISOString() }).eq("id", p.id);
    await logActivity("announcement.send", "announcement", p.id, { delivered });
    revalidatePath("/faculty/announcements");
    return okay({ delivered });
  });
}

export async function deleteAnnouncement(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: z.string().uuid() }).parse(input);
    await requireFaculty();
    const supabase = await createClient();
    const { error } = await supabase.from("announcements").delete().eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("announcement.delete", "announcement", p.id);
    revalidatePath("/faculty/announcements");
    return okay();
  });
}
