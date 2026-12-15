"use server";
import { z } from "zod";
import { istLocalToIso } from "@/lib/timetable";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, loadAdapters, ok, profilesMap, renderTemplate, type ActionResult, type AdminClient, type NotificationChannel } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";

const uuid = z.string().uuid();
const ACTIVE = ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG", "DEGREE_ELIGIBLE"] as const;

/** Resolve target user ids for an announcement scope. */
async function targets(admin: AdminClient, scope: string, programId?: string | null, batchId?: string | null, subjectId?: string | null): Promise<string[]> {
  if (scope === "global") {
    const { data } = await admin.from("profiles").select("id").eq("is_active", true).limit(20000);
    return (data ?? []).map((p) => p.id);
  }
  let q = admin.from("enrolments").select("student_id").in("status", [...ACTIVE]).limit(20000);
  if (scope === "program" && programId) q = q.eq("program_id", programId);
  if (scope === "batch" && batchId) q = q.eq("batch_id", batchId);
  if (scope === "subject" && subjectId) {
    const { data: s } = await admin.from("subjects").select("program_id, semester_id, semesters(number)").eq("id", subjectId).single();
    if (!s) return [];
    q = q.eq("program_id", s.program_id).gte("current_semester", (s.semesters as unknown as { number: number }).number);
  }
  const { data } = await q;
  return Array.from(new Set((data ?? []).map((e) => e.student_id)));
}

/** Insert dashboard rows in chunks + email/SMS fan-out through adapters (mock logs). */
async function fanOut(admin: AdminClient, ann: { id: string; title: string; body: string; channels: NotificationChannel[] }, userIds: string[]) {
  let inserted = 0;
  for (let i = 0; i < userIds.length; i += 500) {
    const chunk = userIds.slice(i, i + 500).map((user_id) => ({ user_id, type: "announcement", title: ann.title, body: ann.body, link: "/me/notifications", payload: { announcement_id: ann.id } as Json, delivered_channels: ann.channels }));
    const { error } = await admin.from("notifications").insert(chunk);
    if (!error) inserted += chunk.length;
  }
  let email = 0, sms = 0;
  const adapters = await loadAdapters();
  if (adapters && (ann.channels.includes("email") || ann.channels.includes("sms"))) {
    const profiles = await profilesMap(admin, userIds);
    for (const uid of userIds) {
      const p = profiles.get(uid);
      if (!p) continue;
      if (ann.channels.includes("email") && p.email && adapters.email) { try { await adapters.email.send({ to: p.email, subject: ann.title, text: ann.body }); email++; } catch { /* ignore */ } }
      if (ann.channels.includes("sms") && p.mobile && adapters.sms) { try { await adapters.sms.send({ to: p.mobile, text: `SSU: ${ann.title} — ${ann.body}`.slice(0, 300) }); sms++; } catch { /* ignore */ } }
    }
  }
  return { inserted, email, sms };
}

const annSchema = z.object({
  title: z.string().min(3).max(160),
  body: z.string().min(3).max(4000),
  scope: z.enum(["global", "program", "batch", "subject"]),
  program_id: z.string().optional(),
  batch_id: z.string().optional(),
  subject_id: z.string().optional(),
  mode: z.enum(["now", "schedule"]),
  scheduled_at: z.string().optional(),
});

export async function createAnnouncement(fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = annSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;
  const channels = fd.getAll("channels").filter((c): c is NotificationChannel => ["dashboard", "email", "sms", "push"].includes(String(c)));
  if (!channels.includes("dashboard")) channels.unshift("dashboard");
  const programId = d.scope === "program" && uuid.safeParse(d.program_id).success ? d.program_id! : null;
  const batchId = d.scope === "batch" && uuid.safeParse(d.batch_id).success ? d.batch_id! : null;
  const subjectId = d.scope === "subject" && uuid.safeParse(d.subject_id).success ? d.subject_id! : null;
  if ((d.scope === "program" && !programId) || (d.scope === "batch" && !batchId) || (d.scope === "subject" && !subjectId)) return fail(`Pick a ${d.scope} for this scope`);
  const scheduledAt = d.mode === "schedule" && d.scheduled_at ? new Date(istLocalToIso(d.scheduled_at)) : null;
  if (d.mode === "schedule" && (!scheduledAt || Number.isNaN(scheduledAt.getTime()))) return fail("Pick a schedule time");
  const { data: ann, error } = await admin.from("announcements").insert({ title: d.title, body: d.body, scope: d.scope, program_id: programId, batch_id: batchId, subject_id: subjectId, channels, scheduled_at: scheduledAt?.toISOString() ?? null, created_by: user.id }).select("id").single();
  if (error) return fail(error.message);
  if (d.mode === "now") {
    const ids = await targets(admin, d.scope, programId, batchId, subjectId);
    const r = await fanOut(admin, { id: ann.id, title: d.title, body: d.body, channels }, ids);
    await admin.from("announcements").update({ sent_at: new Date().toISOString() }).eq("id", ann.id);
    await audit("admin.announcement.send", "announcement", ann.id, { scope: d.scope, ...r });
    revalidatePath("/admin/announcements");
    return ok(`Sent to ${r.inserted} users (dashboard${channels.includes("email") ? `, ${r.email} emails` : ""}${channels.includes("sms") ? `, ${r.sms} SMS` : ""})`, r);
  }
  await audit("admin.announcement.schedule", "announcement", ann.id, { scope: d.scope, scheduled_at: scheduledAt?.toISOString() });
  revalidatePath("/admin/announcements");
  return ok(`Scheduled for ${scheduledAt!.toLocaleString("en-IN")}`);
}

/** Send a scheduled (or unsent) announcement now. */
export async function sendAnnouncementNow(id: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: ann } = await admin.from("announcements").select("*").eq("id", id).maybeSingle();
  if (!ann) return fail("Announcement not found");
  if (ann.sent_at) return fail("Already sent");
  const ids = await targets(admin, ann.scope, ann.program_id, ann.batch_id, ann.subject_id);
  const r = await fanOut(admin, { id: ann.id, title: ann.title, body: ann.body, channels: ann.channels }, ids);
  await admin.from("announcements").update({ sent_at: new Date().toISOString() }).eq("id", id);
  await audit("admin.announcement.send", "announcement", id, { scope: ann.scope, ...r });
  revalidatePath("/admin/announcements");
  return ok(`Sent to ${r.inserted} users · ${r.email} emails · ${r.sms} SMS`);
}

export async function deleteAnnouncement(id: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { error } = await admin.from("announcements").delete().eq("id", id);
  if (error) return fail(error.message);
  await audit("admin.announcement.delete", "announcement", id);
  revalidatePath("/admin/announcements");
  return ok("Announcement deleted");
}

/* ---------------- Templates ---------------- */
const tplSchema = z.object({ key: z.string().regex(/^[a-z0-9_]{3,60}$/, "key: lowercase letters, digits, underscores"), subject: z.string().min(2).max(200), body: z.string().min(2).max(4000), sms: z.string().max(320).optional() });
export async function upsertTemplate(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = tplSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const channels = fd.getAll("channels").filter((c): c is NotificationChannel => ["dashboard", "email", "sms", "push"].includes(String(c)));
  const { error } = await admin.from("notification_templates").upsert({ key: parsed.data.key, subject: parsed.data.subject, body: parsed.data.body, sms: parsed.data.sms || null, channels: channels.length ? channels : ["dashboard"] }, { onConflict: "key" });
  if (error) return fail(error.message);
  await audit("admin.notification_template.upsert", "notification_template", parsed.data.key);
  revalidatePath("/admin/announcements/templates");
  return ok(`Template ${parsed.data.key} saved`);
}

export async function deleteTemplate(key: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { error } = await admin.from("notification_templates").delete().eq("key", key);
  if (error) return fail(error.message);
  await audit("admin.notification_template.delete", "notification_template", key);
  revalidatePath("/admin/announcements/templates");
  return ok("Template deleted");
}

/** Send a test of a template to the signed-in admin. */
export async function testTemplate(key: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { data: tpl } = await admin.from("notification_templates").select("*").eq("key", key).maybeSingle();
  if (!tpl) return fail("Template not found");
  const vars = { name: user.full_name, program: "MBA (Online)", tracking_id: "SSU-26-TEST0001", amount: "25,000", due: "15 Oct 2026", receipt: "RCPT/2026/00001", enrolment_id: "SSU/OL/MBA/2026/0001", email: user.email ?? "", subject: "Marketing Management", time: "6:00 pm", when: "15 min", title: "Assignment 1", semester: "1", sgpa: "8.4", exam: "Term-End Dec 2026", hall_ticket: "HT/26/ABC123/0001", mentor: "Dr. Test Mentor", contact: "mentor@srisriuniversity.edu.in", type: "provisional", url: "https://example.org/verify/abc", document: "Marksheet (10th)", remark: "unclear scan", status: "SHORTLISTED" };
  await admin.from("notifications").insert({ user_id: user.id, type: `test:${key}`, title: renderTemplate(tpl.subject, vars), body: renderTemplate(tpl.body, vars), link: "/admin/announcements/templates", delivered_channels: ["dashboard"] });
  await audit("admin.notification_template.test", "notification_template", key);
  return ok("Test notification sent to your dashboard");
}
