"use server";
import { z } from "zod";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { mentorRoom, notifyMentorMessage } from "@/lib/chat/threads";

export type SentMessage = { id: string; room: string; sender_id: string; body: string; created_at: string };

/** A learner messages their assigned mentor; the mentor gets a dashboard notification and an email. */
export async function messageMentor(body: string): Promise<{ ok: true; message: SentMessage } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  const text = z.string().trim().min(1, "Type a message").max(2000, "Message too long").safeParse(body);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "Invalid message" };
  const supabase = await createClient();
  const { data: ma } = await supabase.from("mentor_assignments").select("mentor_id").eq("student_id", user.id).eq("active", true).limit(1).maybeSingle();
  if (!ma) return { ok: false, error: "No mentor assigned yet" };
  const room = mentorRoom(user.id, ma.mentor_id);
  const { data, error } = await supabase.from("chat_messages").insert({ room, sender_id: user.id, body: text.data }).select("id, room, sender_id, body, created_at").single();
  if (error) return { ok: false, error: error.message };
  await logActivity("mentor.message_from_learner", "chat_messages", data.id, { room });
  await notifyMentorMessage(room, user.id, user.full_name, text.data, true).catch(() => 0);
  return { ok: true, message: data };
}
