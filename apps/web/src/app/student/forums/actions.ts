"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, tryAdmin, notify, subjectFacultyIds } from "../_lib/data";

export async function createThread(formData: FormData) {
  const { user, enrolment, readOnly } = await getStudentContext();
  if (readOnly) return;
  const subjectId = String(formData.get("subject_id") ?? "");
  const groupId = String(formData.get("group_id") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  if (!title || (!subjectId && !groupId)) return;
  const supabase = await createClient();
  let moduleId = String(formData.get("module_id") ?? "") || null;
  if (moduleId) {
    // Only keep a module that belongs to the chosen subject.
    const { data: m } = await supabase.from("modules").select("subject_id").eq("id", moduleId).maybeSingle();
    if (!m || m.subject_id !== subjectId) moduleId = null;
  }
  const { data, error } = await supabase.from("forum_threads").insert({ subject_id: subjectId || null, group_id: groupId || null, module_id: subjectId ? moduleId : null, title, body: body || null, author_id: user.id }).select("id").single();
  if (error || !data) return;
  await logActivity("forum.thread", "forum_thread", data.id, { subject_id: subjectId || null, group_id: groupId || null });
  if (subjectId) {
    const faculty = await subjectFacultyIds(subjectId, enrolment?.batch_id);
    await notify(faculty, { type: "forum_thread", title: `New forum thread: ${title}`, body: body.slice(0, 200), link: `/faculty/forums/${data.id}` });
  }
  revalidatePath("/student/forums");
  redirect(groupId ? `/student/groups/${groupId}` : `/student/forums/${data.id}`);
}

export async function replyToThread(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return;
  const threadId = String(formData.get("thread_id") ?? "");
  const parentId = String(formData.get("parent_id") ?? "") || null;
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  if (!threadId || !body) return;
  const supabase = await createClient();
  const { data: thread } = await supabase.from("forum_threads").select("id, locked, author_id, title, reply_count").eq("id", threadId).maybeSingle();
  if (!thread || thread.locked) return;
  const { data: post } = await supabase.from("forum_posts").insert({ thread_id: threadId, author_id: user.id, parent_id: parentId, body }).select("id").single();
  const admin = tryAdmin();
  if (admin) await admin.from("forum_threads").update({ reply_count: (thread.reply_count ?? 0) + 1, updated_at: new Date().toISOString() }).eq("id", threadId);
  await logActivity("forum.post", "forum_post", post?.id, { thread_id: threadId });
  if (thread.author_id !== user.id) await notify(thread.author_id, { type: "forum_reply", title: `New reply on "${thread.title}"`, body: body.slice(0, 160), link: `/student/forums/${threadId}` });
  revalidatePath(`/student/forums/${threadId}`);
}

/** Like a thread or a post (increment; one like per user is tracked in activity_logs best-effort). */
export async function likeItem(formData: FormData) {
  const { user } = await getStudentContext();
  const kind = String(formData.get("kind") ?? "thread");
  const id = String(formData.get("id") ?? "");
  const threadId = String(formData.get("thread_id") ?? id);
  if (!id) return;
  const admin = tryAdmin();
  if (!admin) return;
  const { count } = await admin.from("activity_logs").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("action", `forum.like.${kind}`).eq("entity_id", id);
  if ((count ?? 0) > 0) return; // already liked
  if (kind === "post") {
    const { data: p } = await admin.from("forum_posts").select("likes").eq("id", id).maybeSingle();
    await admin.from("forum_posts").update({ likes: (p?.likes ?? 0) + 1 }).eq("id", id);
  } else {
    const { data: t } = await admin.from("forum_threads").select("likes").eq("id", id).maybeSingle();
    await admin.from("forum_threads").update({ likes: (t?.likes ?? 0) + 1 }).eq("id", id);
  }
  await logActivity(`forum.like.${kind}`, kind === "post" ? "forum_post" : "forum_thread", id);
  revalidatePath(`/student/forums/${threadId}`);
}
