"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireRole, logActivity } from "@/lib/auth";
import { mentorRoom, notifyMentorMessage } from "@/lib/chat/threads";

export type SentMessage = { id: string; room: string; sender_id: string; body: string; created_at: string };

/** A mentor replies to one mentee; the learner is notified (dashboard + email). */
export async function messageMentee(studentId: string, body: string): Promise<{ ok: true; message: SentMessage } | { ok: false; error: string }> {
  const user = await requireRole("mentor");
  const text = z.string().trim().min(1, "Type a message").max(2000, "Message too long").safeParse(body);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "Invalid message" };
  const supabase = await createClient();
  const { data: ma } = await supabase.from("mentor_assignments").select("id").eq("mentor_id", user.id).eq("student_id", studentId).eq("active", true).limit(1).maybeSingle();
  if (!ma) return { ok: false, error: "This learner is not assigned to you" };
  const room = mentorRoom(user.id, studentId);
  const { data, error } = await supabase.from("chat_messages").insert({ room, sender_id: user.id, body: text.data }).select("id, room, sender_id, body, created_at").single();
  if (error) return { ok: false, error: error.message };
  await supabase.from("chat_reads").upsert({ room, user_id: user.id, read_at: new Date().toISOString() });
  await logActivity("mentor.message_to_learner", "chat_messages", data.id, { room });
  await notifyMentorMessage(room, user.id, user.full_name, text.data, false).catch(() => 0);
  return { ok: true, message: data };
}
