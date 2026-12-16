import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyUsers } from "@/lib/notify";

/**
 * Private 1-to-1 threads on top of `chat_messages`:
 *   doubt:<content_item_id>:<student_id>  — a learner's doubts on one video, seen only by that learner and staff
 *   dm:<id>:<id> (ids sorted)              — mentor ↔ mentee messages
 * Row-level security (migration 0039) lets each learner read only their own rooms; staff read all.
 */
export const doubtRoom = (itemId: string, studentId: string) => `doubt:${itemId}:${studentId}`;
export const mentorRoom = (a: string, b: string) => `dm:${[a, b].sort().join(":")}`;

export function parseDoubtRoom(room: string): { itemId: string; studentId: string } | null {
  const m = room.match(/^doubt:([0-9a-f-]{36}):([0-9a-f-]{36})$/);
  return m ? { itemId: m[1], studentId: m[2] } : null;
}
export function parseMentorRoom(room: string): { a: string; b: string } | null {
  const m = room.match(/^dm:([0-9a-f-]{36}):([0-9a-f-]{36})$/);
  return m ? { a: m[1], b: m[2] } : null;
}

export type DoubtContext = { itemId: string; video: string; chapterId: string; chapter: string; subjectId: string; subject: string; subjectCode: string };

/** Subject / chapter / video titles for a content item. */
export async function doubtContext(itemId: string): Promise<DoubtContext | null> {
  const db = createAdminClient();
  const { data } = await db.from("content_items").select("id, title, chapter:chapters!inner(id, title, module:modules!inner(subject:subjects!inner(id, code, name)))").eq("id", itemId).maybeSingle();
  if (!data) return null;
  const ch = data.chapter as unknown as { id: string; title: string; module: { subject: { id: string; code: string; name: string } } };
  return { itemId, video: data.title, chapterId: ch.id, chapter: ch.title, subjectId: ch.module.subject.id, subject: ch.module.subject.name, subjectCode: ch.module.subject.code };
}

/** Learner name, enrolment number and batch label. */
export async function learnerInfo(studentId: string): Promise<{ name: string; email: string | null; enrolmentNo: string | null; batch: string; batchId: string | null; program: string | null }> {
  const db = createAdminClient();
  const [{ data: p }, { data: e }] = await Promise.all([
    db.from("profiles").select("full_name, email").eq("id", studentId).maybeSingle(),
    db.from("enrolments").select("enrolment_id, batch_id, current_semester, batches(intake_label), programs(code)").eq("student_id", studentId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const b = (e?.batches as unknown as { intake_label: string } | null)?.intake_label;
  const prog = (e?.programs as unknown as { code: string } | null)?.code ?? null;
  return { name: p?.full_name ?? "Learner", email: p?.email ?? null, enrolmentNo: e?.enrolment_id ?? null, batch: [prog, b, e?.current_semester ? `Sem ${e.current_semester}` : null].filter(Boolean).join(" · ") || "—", batchId: e?.batch_id ?? null, program: prog };
}

/** Faculty assigned to the subject (batch-specific assignment first). */
export async function subjectFaculty(subjectId: string, batchId: string | null): Promise<string[]> {
  const { data } = await createAdminClient().from("subject_faculty").select("faculty_id, batch_id").eq("subject_id", subjectId);
  const rows = data ?? [];
  const specific = rows.filter((r) => batchId && r.batch_id === batchId).map((r) => r.faculty_id);
  return Array.from(new Set(specific.length ? specific : rows.map((r) => r.faculty_id)));
}

/**
 * True when the previous message in the room is older than `minutes` or came from someone else —
 * so a burst of messages sends one email, not one per line.
 */
export async function shouldNotify(room: string, senderId: string, minutes = 10): Promise<boolean> {
  const { data } = await createAdminClient().from("chat_messages").select("sender_id, created_at").eq("room", room).order("created_at", { ascending: false }).range(1, 1);
  const prev = data?.[0];
  if (!prev) return true;
  if (prev.sender_id !== senderId) return true;
  return Date.now() - new Date(prev.created_at).getTime() > minutes * 60_000;
}

export async function notifyDoubtToFaculty(room: string, studentId: string, message: string) {
  const parsed = parseDoubtRoom(room);
  if (!parsed) return 0;
  const [ctx, who] = await Promise.all([doubtContext(parsed.itemId), learnerInfo(studentId)]);
  if (!ctx) return 0;
  const faculty = await subjectFaculty(ctx.subjectId, who.batchId);
  if (!faculty.length || !(await shouldNotify(room, studentId))) return 0;
  return notifyUsers(faculty, {
    templateKey: "doubt_received",
    vars: { student: `${who.name}${who.enrolmentNo ? ` (${who.enrolmentNo})` : ""}`, batch: who.batch, subject: `${ctx.subjectCode} ${ctx.subject}`, chapter: ctx.chapter, video: ctx.video, message: message.slice(0, 500) },
    link: `/faculty/doubts?room=${encodeURIComponent(room)}`,
  });
}

export async function notifyDoubtReply(room: string, facultyName: string, facultyId: string, message: string) {
  const parsed = parseDoubtRoom(room);
  if (!parsed) return 0;
  const ctx = await doubtContext(parsed.itemId);
  if (!ctx || !(await shouldNotify(room, facultyId))) return 0;
  const who = await learnerInfo(parsed.studentId);
  return notifyUsers([parsed.studentId], {
    templateKey: "doubt_answered",
    vars: { name: who.name, faculty: facultyName, subject: `${ctx.subjectCode} ${ctx.subject}`, chapter: ctx.chapter, message: message.slice(0, 500) },
    link: `/student/subjects/${ctx.subjectId}/chapters/${ctx.chapterId}?item=${ctx.itemId}`,
  });
}

/** Notify the other side of a mentor ↔ mentee thread (dashboard + email). */
export async function notifyMentorMessage(room: string, senderId: string, senderName: string, message: string, recipientIsMentor: boolean) {
  const parsed = parseMentorRoom(room);
  if (!parsed) return 0;
  const to = parsed.a === senderId ? parsed.b : parsed.a;
  if (!(await shouldNotify(room, senderId))) return 0;
  return notifyUsers([to], {
    templateKey: "mentor_message",
    vars: { sender: senderName, message: message.slice(0, 500) },
    link: recipientIsMentor ? `/mentor/messages?student=${senderId}` : "/student/mentor",
  });
}
