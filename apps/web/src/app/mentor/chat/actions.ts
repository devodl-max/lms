"use server";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { chatRoom } from "@/lib/mentor";

export type ChatMessage = { id: string; sender_id: string; body: string; created_at: string };

/** Post to the mentor group room `mentor:<mentorId>` (RLS: sender_id must be auth.uid()). */
export async function sendChatMessage(body: string): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }> {
  const user = await requireRole("mentor");
  const parsed = z.string().trim().min(1, "Type a message").max(2000, "Message too long").safeParse(body);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("chat_messages").insert({ room: chatRoom(user.id), sender_id: user.id, body: parsed.data }).select("id, sender_id, body, created_at").single();
  if (error) return { ok: false, error: error.message };
  await logActivity("mentor.chat_message", "chat_messages", data.id, { room: chatRoom(user.id) });
  return { ok: true, message: data };
}

/** Poll messages newer than `after` (ISO) for the mentor's room. */
export async function fetchChatMessages(after?: string): Promise<ChatMessage[]> {
  const user = await requireRole("mentor");
  const supabase = await createClient();
  let q = supabase.from("chat_messages").select("id, sender_id, body, created_at").eq("room", chatRoom(user.id)).order("created_at", { ascending: true }).limit(200);
  if (after) q = q.gt("created_at", after);
  const { data } = await q;
  return data ?? [];
}
