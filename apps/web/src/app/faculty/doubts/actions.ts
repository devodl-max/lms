"use server";
import { z } from "zod";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { doubtContext, notifyDoubtReply, parseDoubtRoom } from "@/lib/chat/threads";
import { assertSubjectAuthor } from "@/lib/faculty/guard";

export type SentMessage = { id: string; room: string; sender_id: string; body: string; created_at: string };

/** Faculty (or admin) replies in a learner's private doubt thread; the learner is notified. */
export async function replyDoubt(room: string, body: string): Promise<{ ok: true; message: SentMessage } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => ["faculty", "admin", "super_admin"].includes(r))) return { ok: false, error: "Not allowed" };
  const parsed = parseDoubtRoom(room);
  if (!parsed) return { ok: false, error: "Unknown thread" };
  const text = z.string().trim().min(1, "Type a reply").max(2000, "Message too long").safeParse(body);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "Invalid message" };
  const ctx = await doubtContext(parsed.itemId);
  if (!ctx) return { ok: false, error: "Video not found" };
  try { await assertSubjectAuthor(ctx.subjectId); } catch { return { ok: false, error: "You do not teach this subject" }; }
  const supabase = await createClient();
  const { data, error } = await supabase.from("chat_messages").insert({ room, sender_id: user.id, body: text.data }).select("id, room, sender_id, body, created_at").single();
  if (error) return { ok: false, error: error.message };
  await supabase.from("chat_reads").upsert({ room, user_id: user.id, read_at: new Date().toISOString() });
  await logActivity("doubt.reply", "content_item", parsed.itemId, { room });
  await notifyDoubtReply(room, user.full_name, user.id, text.data).catch(() => 0);
  return { ok: true, message: data };
}
