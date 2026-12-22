"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubject, fail, okay, requireFaculty, type ActionResult } from "@/lib/faculty/guard";
import { notifyUser } from "@/lib/faculty/notify";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : (e as Error).message); }
};
const uuid = z.string().uuid();

async function myThread(threadId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("forum_threads").select("id, subject_id, title, author_id, pinned, locked").eq("id", threadId).maybeSingle();
  if (!data?.subject_id) throw new Error("Thread not found or not a subject forum");
  await assertSubject(data.subject_id);
  return data;
}
const revalidate = (id: string) => { revalidatePath("/faculty/forums"); revalidatePath(`/faculty/forums/${id}`); };

export async function createThread(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: uuid, module_id: uuid.nullable().optional(), title: z.string().min(3).max(200), body: z.string().max(10000).default(""), pinned: z.boolean().default(false) }).parse(input);
    const user = await requireFaculty(); await assertSubject(p.subject_id);
    const supabase = await createClient();
    if (p.module_id) {
      const { data: m } = await supabase.from("modules").select("subject_id").eq("id", p.module_id).maybeSingle();
      if (m?.subject_id !== p.subject_id) return fail("That module is not in this subject");
    }
    const { data, error } = await supabase.from("forum_threads").insert({ subject_id: p.subject_id, module_id: p.module_id ?? null, title: p.title, body: p.body || null, author_id: user.id, pinned: p.pinned }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("forum.thread", "forum_thread", data.id, { subject_id: p.subject_id });
    revalidate(data.id);
    return okay({ id: data.id });
  });
}

export async function setThreadFlags(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, pinned: z.boolean().optional(), locked: z.boolean().optional() }).parse(input);
    await requireFaculty();
    await myThread(p.id);
    const supabase = await createClient();
    const patch: { pinned?: boolean; locked?: boolean } = {};
    if (p.pinned !== undefined) patch.pinned = p.pinned;
    if (p.locked !== undefined) patch.locked = p.locked;
    const { error } = await supabase.from("forum_threads").update(patch).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("forum.moderate", "forum_thread", p.id, patch);
    revalidate(p.id);
    return okay();
  });
}

export async function replyToThread(input: unknown) {
  return wrap(async () => {
    const p = z.object({ thread_id: uuid, body: z.string().min(1).max(10000), parent_id: uuid.nullable().default(null), faculty_pinned: z.boolean().default(false) }).parse(input);
    const user = await requireFaculty();
    const t = await myThread(p.thread_id);
    const supabase = await createClient();
    const { data, error } = await supabase.from("forum_posts").insert({ thread_id: p.thread_id, author_id: user.id, parent_id: p.parent_id, body: p.body.trim(), faculty_pinned: p.faculty_pinned }).select("id").single();
    if (error) return fail(error.message);
    const { count } = await supabase.from("forum_posts").select("id", { count: "exact", head: true }).eq("thread_id", p.thread_id);
    await supabase.from("forum_threads").update({ reply_count: count ?? 0 }).eq("id", p.thread_id);
    await logActivity("forum.reply", "forum_post", data.id, { thread_id: p.thread_id, faculty_pinned: p.faculty_pinned });
    if (t.author_id !== user.id) await notifyUser(t.author_id, { type: "forum_reply", title: `Faculty replied: ${t.title}`, body: p.body.slice(0, 140), link: `/student/forums/${p.thread_id}` });
    revalidate(p.thread_id);
    return okay({ id: data.id });
  });
}

export async function pinReply(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, thread_id: uuid, faculty_pinned: z.boolean() }).parse(input);
    await requireFaculty();
    await myThread(p.thread_id);
    const supabase = await createClient();
    const { error } = await supabase.from("forum_posts").update({ faculty_pinned: p.faculty_pinned }).eq("id", p.id).eq("thread_id", p.thread_id);
    if (error) return fail(error.message);
    await logActivity("forum.moderate", "forum_post", p.id, { faculty_pinned: p.faculty_pinned });
    revalidate(p.thread_id);
    return okay();
  });
}

/** Delete a post. RLS has no delete policy for staff, so this goes through the admin client after the subject check. */
export async function deletePost(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, thread_id: uuid, reason: z.string().max(300).default("") }).parse(input);
    await requireFaculty();
    await myThread(p.thread_id);
    const admin = createAdminClient();
    const { error } = await admin.from("forum_posts").delete().eq("id", p.id).eq("thread_id", p.thread_id);
    if (error) return fail(error.message);
    const { count } = await admin.from("forum_posts").select("id", { count: "exact", head: true }).eq("thread_id", p.thread_id);
    await admin.from("forum_threads").update({ reply_count: count ?? 0 }).eq("id", p.thread_id);
    await logActivity("forum.moderate", "forum_post", p.id, { deleted: true, reason: p.reason });
    revalidate(p.thread_id);
    return okay();
  });
}

export async function deleteThread(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, reason: z.string().max(300).default("") }).parse(input);
    await requireFaculty();
    await myThread(p.id);
    const admin = createAdminClient();
    const { error } = await admin.from("forum_threads").delete().eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("forum.moderate", "forum_thread", p.id, { deleted: true, reason: p.reason });
    revalidatePath("/faculty/forums");
    return okay();
  });
}
