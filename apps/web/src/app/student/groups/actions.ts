"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, tryAdmin } from "../_lib/data";

/** Join a community (cross-program) group — RLS allows self-insert only for type='community'. */
export async function joinCommunity(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  const groupId = String(formData.get("group_id") ?? "");
  if (!groupId || readOnly) return;
  const supabase = await createClient();
  const { error } = await supabase.from("group_members").insert({ group_id: groupId, user_id: user.id });
  if (!error) await logActivity("group.join", "group", groupId);
  revalidatePath("/student/groups");
}

export async function leaveCommunity(formData: FormData) {
  const { user } = await getStudentContext();
  const groupId = String(formData.get("group_id") ?? "");
  if (!groupId) return;
  const admin = tryAdmin();
  if (!admin) return;
  const { data: g } = await admin.from("groups").select("type").eq("id", groupId).maybeSingle();
  if (g?.type !== "community") return;
  await admin.from("group_members").delete().eq("group_id", groupId).eq("user_id", user.id);
  await logActivity("group.leave", "group", groupId);
  revalidatePath("/student/groups");
}

/** Save the group wiki (creates it on first save) and record a revision. */
export async function saveWiki(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return;
  const groupId = String(formData.get("group_id") ?? "");
  const wikiId = String(formData.get("wiki_id") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 200) || "Group wiki";
  const body = String(formData.get("body") ?? "").slice(0, 100_000);
  if (!groupId) return;
  const supabase = await createClient();
  if (wikiId) {
    const { data: w } = await supabase.from("wikis").select("id, version, body").eq("id", wikiId).maybeSingle();
    if (!w) return;
    const version = (w.version ?? 1) + 1;
    await supabase.from("wiki_revisions").insert({ wiki_id: w.id, version: w.version ?? 1, body: w.body, edited_by: user.id });
    await supabase.from("wikis").update({ title, body, version, updated_by: user.id }).eq("id", w.id);
    await logActivity("wiki.edit", "wiki", w.id, { version });
  } else {
    const { data: w } = await supabase.from("wikis").insert({ group_id: groupId, title, body, version: 1, updated_by: user.id }).select("id").single();
    if (w) await logActivity("wiki.create", "wiki", w.id);
  }
  revalidatePath(`/student/groups/${groupId}`);
}

/** Restore a previous wiki revision (keeps history: current body becomes a new revision). */
export async function restoreWikiRevision(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return;
  const groupId = String(formData.get("group_id") ?? "");
  const revisionId = String(formData.get("revision_id") ?? "");
  const supabase = await createClient();
  const { data: r } = await supabase.from("wiki_revisions").select("id, wiki_id, body, version").eq("id", revisionId).maybeSingle();
  if (!r) return;
  const { data: w } = await supabase.from("wikis").select("id, version, body").eq("id", r.wiki_id).maybeSingle();
  if (!w) return;
  await supabase.from("wiki_revisions").insert({ wiki_id: w.id, version: w.version, body: w.body, edited_by: user.id });
  await supabase.from("wikis").update({ body: r.body, version: w.version + 1, updated_by: user.id }).eq("id", w.id);
  await logActivity("wiki.restore", "wiki", w.id, { from_version: r.version });
  revalidatePath(`/student/groups/${groupId}`);
}

/** Breakout / project note — stored as a group forum thread so everyone in the group can see it. */
export async function addGroupNote(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return;
  const groupId = String(formData.get("group_id") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  if (!groupId || !title) return;
  const supabase = await createClient();
  const { data } = await supabase.from("forum_threads").insert({ group_id: groupId, title, body: body || null, author_id: user.id }).select("id").single();
  if (data) await logActivity("group.note", "forum_thread", data.id, { group_id: groupId });
  revalidatePath(`/student/groups/${groupId}`);
}
