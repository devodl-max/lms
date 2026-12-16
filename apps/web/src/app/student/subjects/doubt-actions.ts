"use server";
import { z } from "zod";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { doubtRoom, notifyDoubtToFaculty } from "@/lib/chat/threads";

export type SentMessage = { id: string; room: string; sender_id: string; body: string; created_at: string };

/** A learner posts a doubt on a video. Only that learner and staff can read the thread; the course faculty are notified. */
export async function sendDoubt(contentItemId: string, body: string): Promise<{ ok: true; message: SentMessage } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  const text = z.string().trim().min(1, "Type your doubt").max(2000, "Message too long").safeParse(body);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "Invalid message" };
  const supabase = await createClient();
  // RLS: the learner can read this item only if it belongs to their programme.
  const { data: item } = await supabase.from("content_items").select("id").eq("id", contentItemId).maybeSingle();
  if (!item) return { ok: false, error: "Video not found" };
  const room = doubtRoom(contentItemId, user.id);
  const { data, error } = await supabase.from("chat_messages").insert({ room, sender_id: user.id, body: text.data }).select("id, room, sender_id, body, created_at").single();
  if (error) return { ok: false, error: error.message };
  await logActivity("doubt.ask", "content_item", contentItemId, { room });
  await notifyDoubtToFaculty(room, user.id, text.data).catch(() => 0);
  return { ok: true, message: data };
}
