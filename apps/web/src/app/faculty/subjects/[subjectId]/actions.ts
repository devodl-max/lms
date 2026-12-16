"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getAdapters } from "@/lib/adapters-safe";
import { logActivity } from "@/lib/auth";
import { assertSubjectAuthor, requireContentAuthor, chapterSubjectId, fail, okay, type ActionResult } from "@/lib/faculty/guard";
import { pushVideo } from "@/lib/faculty/adapters";
import { validContentName } from "@/lib/utils";
import { notifyUser, notifyUsers } from "@/lib/faculty/notify";

const uuid = z.string().uuid();
const path = (subjectId: string) => `/faculty/subjects/${subjectId}`;

async function guardChapter(chapterId: string) {
  const sid = await chapterSubjectId(chapterId);
  if (!sid) throw new Error("Chapter not found");
  await assertSubjectAuthor(sid);
  return sid;
}
async function guardContent(contentId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("content_items").select("*").eq("id", contentId).maybeSingle();
  if (!data) throw new Error("Content not found");
  const sid = await guardChapter(data.chapter_id);
  return { item: data, subjectId: sid };
}
const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail((e as Error).message); }
};

/* ---------------- Modules ---------------- */
export async function createModule(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: uuid, title: z.string().min(2).max(200), description: z.string().max(2000).optional() }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { count } = await supabase.from("modules").select("id", { count: "exact", head: true }).eq("subject_id", p.subject_id);
    const { data, error } = await supabase.from("modules").insert({ subject_id: p.subject_id, title: p.title, description: p.description ?? null, order: (count ?? 0) + 1 }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("module.create", "module", data.id, { subject_id: p.subject_id });
    revalidatePath(path(p.subject_id));
    return okay({ id: data.id });
  });
}
export async function updateModule(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, subject_id: uuid, title: z.string().min(2).max(200), description: z.string().max(2000).nullable().optional() }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { error } = await supabase.from("modules").update({ title: p.title, description: p.description ?? null }).eq("id", p.id).eq("subject_id", p.subject_id);
    if (error) return fail(error.message);
    revalidatePath(path(p.subject_id));
    return okay();
  });
}
export async function reorderModules(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: uuid, ids: z.array(uuid).min(1) }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    for (let i = 0; i < p.ids.length; i++) await supabase.from("modules").update({ order: i + 1 }).eq("id", p.ids[i]).eq("subject_id", p.subject_id);
    revalidatePath(path(p.subject_id));
    return okay();
  });
}
export async function deleteModule(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, subject_id: uuid }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { count } = await supabase.from("chapters").select("id", { count: "exact", head: true }).eq("module_id", p.id);
    if (count) return fail("Delete or move its chapters first");
    const { error } = await supabase.from("modules").delete().eq("id", p.id).eq("subject_id", p.subject_id);
    if (error) return fail(error.message);
    await logActivity("module.delete", "module", p.id);
    revalidatePath(path(p.subject_id));
    return okay();
  });
}

/* ---------------- Chapters ---------------- */
const unlockRule = z.object({ type: z.enum(["prev_quiz_passed", "prev_content_completed", "none"]) });
export async function createChapter(input: unknown) {
  return wrap(async () => {
    const p = z.object({ module_id: uuid, subject_id: uuid, title: z.string().min(2).max(200), estimated_hours: z.coerce.number().min(0).max(200).default(2) }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { data: mod } = await supabase.from("modules").select("subject_id").eq("id", p.module_id).maybeSingle();
    if (mod?.subject_id !== p.subject_id) return fail("Module does not belong to this subject");
    const { data: prev } = await supabase.from("chapters").select("id, order").eq("module_id", p.module_id).order("order", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await supabase.from("chapters").insert({ module_id: p.module_id, title: p.title, order: (prev?.order ?? 0) + 1, estimated_hours: p.estimated_hours, prerequisite_chapter_id: prev?.id ?? null, unlock_rule: { type: prev ? "prev_quiz_passed" : "none" } }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("chapter.create", "chapter", data.id, { module_id: p.module_id });
    revalidatePath(path(p.subject_id));
    return okay({ id: data.id });
  });
}
export async function updateChapter(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, subject_id: uuid, title: z.string().min(2).max(200), estimated_hours: z.coerce.number().min(0).max(200), prerequisite_chapter_id: uuid.nullable(), unlock_rule: unlockRule }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    if (p.prerequisite_chapter_id === p.id) return fail("A chapter cannot be its own prerequisite");
    const supabase = await createClient();
    const { error } = await supabase.from("chapters").update({ title: p.title, estimated_hours: p.estimated_hours, prerequisite_chapter_id: p.prerequisite_chapter_id, unlock_rule: p.unlock_rule }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("chapter.update", "chapter", p.id, { unlock_rule: p.unlock_rule.type });
    revalidatePath(path(p.subject_id));
    return okay();
  });
}
export async function reorderChapters(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: uuid, module_id: uuid, ids: z.array(uuid).min(1) }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    for (let i = 0; i < p.ids.length; i++) await supabase.from("chapters").update({ order: i + 1 }).eq("id", p.ids[i]).eq("module_id", p.module_id);
    revalidatePath(path(p.subject_id));
    return okay();
  });
}
export async function deleteChapter(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, subject_id: uuid }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { count } = await supabase.from("content_items").select("id", { count: "exact", head: true }).eq("chapter_id", p.id).is("deleted_at", null);
    if (count) return fail("Remove its content items first");
    const { error } = await supabase.from("chapters").delete().eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("chapter.delete", "chapter", p.id);
    revalidatePath(path(p.subject_id));
    return okay();
  });
}

/* ---------------- Default in-video checkpoint ---------------- */
// Every new video gets a checkpoint at a default time with a default question, so the pop-up quiz works from day one.
// Faculty / admin then edit the time, the question and its options (content manager → checkpoint chip → Edit).
const topicOf = (title: string) => title.replace(/^Ud+-/, "").replace(/-d{2}$/, "").trim() || title;
export async function defaultCheckpointTime(durationSeconds: number | null | undefined): Promise<number> {
  return durationSeconds && durationSeconds > 60 ? Math.floor(durationSeconds / 2) : 300;
}
async function insertDefaultCheckpoint(supabase: Awaited<ReturnType<typeof createClient>>, item: { id: string; chapter_id: string; title: string; duration_seconds: number | null }, subjectId: string, userId: string) {
  const topic = topicOf(item.title);
  const { data: q, error: qErr } = await supabase.from("question_bank").insert({
    subject_id: subjectId, chapter_id: item.chapter_id, type: "mcq", difficulty: "easy", marks: 1, tags: ["default-checkpoint"], created_by: userId,
    body: { text: `Quick check: what is this part of the lecture mainly about? (Default question — faculty, please edit.)`, options: [{ id: "a", text: topic }, { id: "b", text: "A topic from a different subject" }, { id: "c", text: "None of these" }, { id: "d", text: "I am not sure yet" }] },
    answer: { correct: ["a"] },
  }).select("id").single();
  if (qErr || !q) return null;
  const { data: quiz } = await supabase.from("quizzes").insert({
    chapter_id: item.chapter_id, subject_id: subjectId, title: "Checkpoint", question_ids: [q.id], selection_rules: { count: 1 }, randomise: false, attempts_allowed: 99, pass_percent: 0,
    is_embedded_in_video: true, quiz_type: "video_checkpoint", video_timestamp: await defaultCheckpointTime(item.duration_seconds), content_item_id: item.id, published: true, created_by: userId,
  }).select("id").single();
  return quiz?.id ?? null;
}

/* ---------------- Content items ---------------- */
const contentFields = z.object({
  type: z.enum(["video", "pdf", "doc", "ppt", "audio", "scorm", "xapi", "link", "reading"]),
  title: z.string().min(5).max(120).refine(validContentName, "Use the naming convention U<unit>-<Topic>-<2-digit sequence>, e.g. U1-Introduction-01"),
  primary_url: z.string().url().nullable().optional().or(z.literal("")),
  backup_url: z.string().url().nullable().optional().or(z.literal("")),
  file_ref: z.string().max(500).nullable().optional(),
  is_downloadable: z.boolean().default(false),
  duration_seconds: z.coerce.number().int().min(0).max(86400).nullable().optional(),
  transcript: z.string().max(200000).nullable().optional(),
  video_index: z.array(z.object({ t: z.coerce.number().int().min(0), label: z.string().min(1).max(120) })).max(200).default([]),
});
const clean = (v: string | null | undefined) => (v ? v : null);

export async function createContent(input: unknown) {
  return wrap(async () => {
    const p = contentFields.extend({ chapter_id: uuid, subject_id: uuid }).parse(input);
    const user = await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    if ((await guardChapter(p.chapter_id)) !== p.subject_id) return fail("Chapter does not belong to this subject");
    const supabase = await createClient();
    const { count } = await supabase.from("content_items").select("id", { count: "exact", head: true }).eq("chapter_id", p.chapter_id);
    const { data, error } = await supabase.from("content_items").insert({
      chapter_id: p.chapter_id, type: p.type, title: p.title.trim(), order: (count ?? 0) + 1, primary_url: clean(p.primary_url), backup_url: clean(p.backup_url), file_ref: clean(p.file_ref),
      is_downloadable: false, duration_seconds: p.duration_seconds ?? null, transcript: clean(p.transcript), video_index: p.video_index, created_by: user.id, version: 1,
    }).select("id").single();
    if (error) return fail(error.message);
    await supabase.from("content_versions").insert({ content_item_id: data.id, version: 1, file_ref: clean(p.file_ref), primary_url: clean(p.primary_url), backup_url: clean(p.backup_url), changed_by: user.id, change_note: "Created" });
    const checkpointId = p.type === "video" ? await insertDefaultCheckpoint(supabase, { id: data.id, chapter_id: p.chapter_id, title: p.title.trim(), duration_seconds: p.duration_seconds ?? null }, p.subject_id, user.id) : null;
    await logActivity("content.create", "content_item", data.id, { chapter_id: p.chapter_id, type: p.type, title: p.title, default_checkpoint: checkpointId });
    revalidatePath(path(p.subject_id));
    return okay({ id: data.id });
  });
}

export async function updateContent(input: unknown) {
  return wrap(async () => {
    const p = contentFields.extend({ id: uuid, change_note: z.string().min(2).max(300) }).parse(input);
    const user = await requireContentAuthor();
    const { item, subjectId } = await guardContent(p.id);
    const supabase = await createClient();
    const version = item.version + 1;
    const { error } = await supabase.from("content_items").update({
      type: p.type, title: p.title.trim(), primary_url: clean(p.primary_url), backup_url: clean(p.backup_url), file_ref: clean(p.file_ref), is_downloadable: false,
      duration_seconds: p.duration_seconds ?? null, transcript: clean(p.transcript), video_index: p.video_index, version,
    }).eq("id", p.id);
    if (error) return fail(error.message);
    await supabase.from("content_versions").insert({ content_item_id: p.id, version, file_ref: clean(p.file_ref), primary_url: clean(p.primary_url), backup_url: clean(p.backup_url), changed_by: user.id, change_note: p.change_note });
    await logActivity("content.version", "content_item", p.id, { version, note: p.change_note });
    revalidatePath(path(subjectId));
    return okay({ version });
  });
}

export async function publishContent(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, publish: z.boolean() }).parse(input);
    await requireContentAuthor();
    const { item, subjectId } = await guardContent(p.id);
    // A text note (type "reading") is publishable on its own text; every other type needs a URL or an uploaded file.
    const hasText = item.type === "reading" && !!item.transcript?.trim();
    if (p.publish && !item.primary_url && !item.file_ref && !hasText) return fail(item.type === "reading" ? "Write the text (or add a URL / file) before publishing" : "Add a URL or upload a file before publishing");
    const supabase = await createClient();
    const { error } = await supabase.from("content_items").update({ published_at: p.publish ? new Date().toISOString() : null }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity(p.publish ? "content.publish" : "content.unpublish", "content_item", p.id, { title: item.title });
    revalidatePath(path(subjectId));
    return okay();
  });
}

export async function rollbackContent(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, version_id: uuid }).parse(input);
    const user = await requireContentAuthor();
    const { item, subjectId } = await guardContent(p.id);
    const supabase = await createClient();
    const { data: v } = await supabase.from("content_versions").select("*").eq("id", p.version_id).eq("content_item_id", p.id).maybeSingle();
    if (!v) return fail("Version not found");
    const version = item.version + 1;
    const { error } = await supabase.from("content_items").update({ file_ref: v.file_ref, primary_url: v.primary_url, backup_url: v.backup_url, version }).eq("id", p.id);
    if (error) return fail(error.message);
    await supabase.from("content_versions").insert({ content_item_id: p.id, version, file_ref: v.file_ref, primary_url: v.primary_url, backup_url: v.backup_url, changed_by: user.id, change_note: `Rollback to v${v.version}` });
    await logActivity("content.rollback", "content_item", p.id, { from: item.version, to_version: v.version, new_version: version });
    revalidatePath(path(subjectId));
    return okay({ version });
  });
}

export async function deleteContent(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireContentAuthor();
    const { subjectId } = await guardContent(p.id);
    const supabase = await createClient();
    const { error } = await supabase.from("content_items").update({ deleted_at: new Date().toISOString(), published_at: null }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("content.delete", "content_item", p.id);
    revalidatePath(path(subjectId));
    return okay();
  });
}

export async function reorderContent(input: unknown) {
  return wrap(async () => {
    const p = z.object({ chapter_id: uuid, ids: z.array(uuid).min(1) }).parse(input);
    await requireContentAuthor();
    const subjectId = await guardChapter(p.chapter_id);
    const supabase = await createClient();
    for (let i = 0; i < p.ids.length; i++) await supabase.from("content_items").update({ order: i + 1 }).eq("id", p.ids[i]).eq("chapter_id", p.chapter_id);
    revalidatePath(path(subjectId));
    return okay();
  });
}

export async function listVersions(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireContentAuthor(); await guardContent(p.id);
    const supabase = await createClient();
    const { data } = await supabase.from("content_versions").select("id, version, file_ref, primary_url, backup_url, change_note, created_at, changed_by, profile:profiles(full_name)").eq("content_item_id", p.id).order("version", { ascending: false });
    return okay((data ?? []).map((v) => ({ ...v, changed_by_name: v.profile?.full_name ?? "" })));
  });
}

/** Push the video to the primary or backup host through the adapters (mock by default) and store the playback URL as a new version. */
export async function pushVideoToHost(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, target: z.enum(["primary", "backup"]) }).parse(input);
    const user = await requireContentAuthor();
    const { item, subjectId } = await guardContent(p.id);
    const supabase = await createClient();
    let source = item.primary_url ?? item.backup_url ?? null;
    if (!source && item.file_ref) {
      const { data } = await supabase.storage.from("content").createSignedUrl(item.file_ref, 3600);
      source = data?.signedUrl ?? null;
    }
    if (!source) return fail("Add a source URL or upload the file first");
    const res = await pushVideo(p.target, source, item.title);
    const version = item.version + 1;
    const patch = p.target === "primary" ? { primary_url: res.url } : { backup_url: res.url };
    await supabase.from("content_items").update({ ...patch, version }).eq("id", p.id);
    await supabase.from("content_versions").insert({ content_item_id: p.id, version, file_ref: item.file_ref, primary_url: p.target === "primary" ? res.url : item.primary_url, backup_url: p.target === "backup" ? res.url : item.backup_url, changed_by: user.id, change_note: `Pushed to ${p.target} host (${res.provider}, id ${res.videoId})` });
    await logActivity("content.version", "content_item", p.id, { version, push: p.target, videoId: res.videoId });
    revalidatePath(path(subjectId));
    return okay({ url: res.url, version });
  });
}

export async function signedContentUrl(input: unknown) {
  return wrap(async () => {
    const p = z.object({ file_ref: z.string().min(1) }).parse(input);
    await requireContentAuthor();
    const supabase = await createClient();
    const { data, error } = await supabase.storage.from("content").createSignedUrl(p.file_ref, 3600);
    if (error || !data) return fail(error?.message ?? "Cannot sign URL");
    return okay({ url: data.signedUrl });
  });
}

/* ---------------- In-video quiz checkpoints ---------------- */
export async function createCheckpoint(input: unknown) {
  return wrap(async () => {
    const p = z.object({ content_item_id: uuid, title: z.string().min(2).max(200), video_timestamp: z.coerce.number().int().min(0), question_ids: z.array(uuid).min(1).max(20), pass_percent: z.coerce.number().min(0).max(100).default(40) }).parse(input);
    const user = await requireContentAuthor();
    const { item, subjectId } = await guardContent(p.content_item_id);
    const supabase = await createClient();
    const { data, error } = await supabase.from("quizzes").insert({ chapter_id: item.chapter_id, subject_id: subjectId, title: p.title, question_ids: p.question_ids, selection_rules: { count: p.question_ids.length }, randomise: false, attempts_allowed: 99, pass_percent: p.pass_percent, is_embedded_in_video: true, quiz_type: "video_checkpoint", video_timestamp: p.video_timestamp, content_item_id: p.content_item_id, published: true, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("quiz.publish", "quiz", data.id, { embedded: true, content_item_id: p.content_item_id, t: p.video_timestamp });
    revalidatePath(path(subjectId));
    return okay({ id: data.id });
  });
}
export type CheckpointDetail = { id: string; title: string; video_timestamp: number; pass_percent: number; question: { id: string; text: string; options: { id: string; text: string }[]; correct: string } | null };
export async function getCheckpoint(input: unknown): Promise<ActionResult<CheckpointDetail>> {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireContentAuthor();
    const supabase = await createClient();
    const { data: quiz } = await supabase.from("quizzes").select("id, title, video_timestamp, pass_percent, question_ids, subject_id").eq("id", p.id).eq("is_embedded_in_video", true).maybeSingle();
    if (!quiz) return fail("Checkpoint not found");
    await assertSubjectAuthor(quiz.subject_id!);
    const qid = (quiz.question_ids ?? [])[0];
    const { data: q } = qid ? await supabase.from("question_bank").select("id, type, body, answer").eq("id", qid).maybeSingle() : { data: null };
    const body = (q?.body ?? {}) as { text?: string; options?: { id: string; text: string }[] };
    const correct = ((q?.answer ?? {}) as { correct?: string[] }).correct?.[0] ?? "a";
    return okay({ id: quiz.id, title: quiz.title, video_timestamp: quiz.video_timestamp ?? 0, pass_percent: Number(quiz.pass_percent ?? 0), question: q && q.type === "mcq" ? { id: q.id, text: body.text ?? "", options: body.options ?? [], correct } : null });
  });
}
export async function updateCheckpoint(input: unknown) {
  return wrap(async () => {
    const p = z.object({
      id: uuid, subject_id: uuid, title: z.string().min(2).max(200), video_timestamp: z.coerce.number().int().min(0), pass_percent: z.coerce.number().min(0).max(100),
      question: z.object({ id: uuid, text: z.string().trim().min(5).max(1000), options: z.array(z.object({ id: z.string().min(1).max(4), text: z.string().trim().min(1).max(300) })).min(2).max(6), correct: z.string().min(1).max(4) }).nullable().optional(),
    }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { error } = await supabase.from("quizzes").update({ title: p.title, video_timestamp: p.video_timestamp, pass_percent: p.pass_percent }).eq("id", p.id).eq("is_embedded_in_video", true).eq("subject_id", p.subject_id);
    if (error) return fail(error.message);
    if (p.question) {
      if (!p.question.options.some((o) => o.id === p.question!.correct)) return fail("Pick the correct option");
      const { error: qe } = await supabase.from("question_bank").update({ body: { text: p.question.text, options: p.question.options }, answer: { correct: [p.question.correct] }, tags: ["checkpoint"] }).eq("id", p.question.id).eq("subject_id", p.subject_id);
      if (qe) return fail(qe.message);
    }
    await logActivity("quiz.checkpoint_update", "quiz", p.id, { t: p.video_timestamp });
    revalidatePath(path(p.subject_id));
    return okay();
  });
}
export async function deleteCheckpoint(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, subject_id: uuid }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { error } = await supabase.from("quizzes").delete().eq("id", p.id).eq("is_embedded_in_video", true);
    if (error) return fail(error.message);
    await logActivity("quiz.delete", "quiz", p.id);
    revalidatePath(path(p.subject_id));
    return okay();
  });
}

/* ---------------- Student overrides ---------------- */
export async function unlockChapterForStudent(input: unknown) {
  return wrap(async () => {
    const p = z.object({ chapter_id: uuid, student_id: uuid, reason: z.string().min(3).max(500) }).parse(input);
    const user = await requireContentAuthor();
    const subjectId = await guardChapter(p.chapter_id);
    const supabase = await createClient();
    // RLS grants faculty insert only; an existing unlock (23505) is treated as success.
    const { error } = await supabase.from("chapter_unlocks").insert({ chapter_id: p.chapter_id, student_id: p.student_id, unlocked_by: user.id, reason: p.reason });
    if (error && error.code !== "23505") return fail(error.message);
    const { data: ch } = await supabase.from("chapters").select("title").eq("id", p.chapter_id).maybeSingle();
    await notifyUser(p.student_id, { type: "chapter_unlocked", title: `Chapter unlocked: ${ch?.title ?? ""}`, body: p.reason, link: `/student/subjects/${subjectId}` });
    await logActivity("chapter.unlock", "chapter", p.chapter_id, { student_id: p.student_id, reason: p.reason });
    revalidatePath(path(subjectId));
    return okay();
  });
}

/* ---------------- Bulk chapters ("number of chapters per course") ---------------- */
export async function createChapters(input: unknown) {
  return wrap(async () => {
    const p = z.object({ module_id: uuid, subject_id: uuid, title: z.string().trim().min(2).max(180), count: z.coerce.number().int().min(1).max(30), estimated_hours: z.coerce.number().min(0).max(200).default(2) }).parse(input);
    let created = 0;
    for (let i = 1; i <= p.count; i++) {
      const r = await createChapter({ module_id: p.module_id, subject_id: p.subject_id, title: p.count === 1 ? p.title : `${p.title} ${i}`, estimated_hours: p.estimated_hours });
      if (!r.ok) return fail(`Created ${created} chapter(s); then: ${r.error}`);
      created++;
    }
    return okay({ created });
  });
}

/* ---------------- Live classes per chapter ---------------- */
const liveSchema = z.object({
  subject_id: uuid,
  chapter_id: uuid,
  batch_semester_id: uuid,
  title: z.string().trim().min(3).max(160),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time"),
  duration_minutes: z.coerce.number().int().min(15).max(300),
});

/** Schedule a live class for a chapter: session row (+ Teams link via the meetings adapter) and a note to the batch. */
export async function scheduleChapterLiveClass(input: unknown) {
  return wrap(async () => {
    const p = liveSchema.parse(input);
    const user = await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    if ((await guardChapter(p.chapter_id)) !== p.subject_id) return fail("Chapter does not belong to this subject");
    // Date and time are entered in IST.
    const starts = new Date(`${p.date}T${p.time}:00+05:30`);
    if (Number.isNaN(starts.getTime())) return fail("Invalid date or time");
    if (starts.getTime() < Date.now() - 5 * 60_000) return fail("Choose a time in the future");
    const ends = new Date(starts.getTime() + p.duration_minutes * 60_000);
    const admin = createAdminClient();
    const { data: subj } = await admin.from("subjects").select("semester_id").eq("id", p.subject_id).single();
    const { data: bs } = await admin.from("batch_semesters").select("id, batch_id, semester_id").eq("id", p.batch_semester_id).maybeSingle();
    if (!bs || bs.semester_id !== subj?.semester_id) return fail("That batch is not running this subject's semester");
    const { data: sf } = await admin.from("subject_faculty").select("faculty_id").eq("subject_id", p.subject_id).or(`batch_id.eq.${bs.batch_id},batch_id.is.null`).limit(1).maybeSingle();
    const facultyId = user.roles.includes("faculty") ? user.id : sf?.faculty_id ?? null;
    const { data: row, error } = await admin.from("sessions").insert({ batch_semester_id: bs.id, subject_id: p.subject_id, chapter_id: p.chapter_id, faculty_id: facultyId, title: p.title, starts_at: starts.toISOString(), ends_at: ends.toISOString(), provider: "teams", status: "scheduled" }).select("id").single();
    if (error) return fail(error.message);
    try {
      const a = await getAdapters();
      const { data: fac } = facultyId ? await admin.from("profiles").select("email").eq("id", facultyId).maybeSingle() : { data: null };
      const m = await a.meetings.createMeeting({ subject: p.title, startsAt: starts.toISOString(), endsAt: ends.toISOString(), sessionId: row.id, coOrganizerEmail: fac?.email ?? undefined });
      await admin.from("sessions").update({ join_url: m.joinUrl, teams_meeting_id: m.meetingId }).eq("id", row.id);
    } catch (e) {
      console.warn("[live-class] meeting creation failed", (e as Error).message);
    }
    const { data: students } = await admin.from("enrolments").select("student_id").eq("batch_id", bs.batch_id).not("status", "in", "(WITHDRAWN,SUSPENDED,ALUMNI,GRADUATED)").limit(3000);
    const when = starts.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    await notifyUsers((students ?? []).map((x) => x.student_id), { type: "live_class", title: `Live class scheduled: ${p.title}`, body: `${when} IST · join from the chapter page or Live Classes`, link: "/student/classes", channels: ["dashboard", "email"] });
    await logActivity("session.chapter_live_class", "session", row.id, { chapter_id: p.chapter_id, by: user.id });
    revalidatePath(path(p.subject_id));
    return okay({ id: row.id });
  });
}

export async function cancelChapterLiveClass(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, subject_id: uuid }).parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const admin = createAdminClient();
    const { data: sess } = await admin.from("sessions").select("id, subject_id, chapter_id, title, starts_at, batch_semester_id").eq("id", p.id).maybeSingle();
    if (!sess || sess.subject_id !== p.subject_id || !sess.chapter_id) return fail("Live class not found");
    const { error } = await admin.from("sessions").update({ status: "cancelled" }).eq("id", p.id);
    if (error) return fail(error.message);
    const { data: bs } = await admin.from("batch_semesters").select("batch_id").eq("id", sess.batch_semester_id).maybeSingle();
    if (bs) {
      const { data: students } = await admin.from("enrolments").select("student_id").eq("batch_id", bs.batch_id).limit(3000);
      await notifyUsers((students ?? []).map((x) => x.student_id), { type: "live_class", title: `Live class cancelled: ${sess.title ?? "class"}`, body: new Date(sess.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST", link: "/student/classes", channels: ["dashboard", "email"] });
    }
    await logActivity("session.chapter_live_class_cancel", "session", p.id, {});
    revalidatePath(path(p.subject_id));
    return okay();
  });
}
