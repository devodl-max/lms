"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, notify, subjectFacultyIds, tryAdmin, adminUserIds } from "../_lib/data";
import { toClientQuestion, isCorrect, type ClientQuestion } from "../_lib/quiz";

/* ---------------- Content progress (called every 15s by the player) ---------------- */
export async function saveProgress(contentItemId: string, data: { position: number; watchSeconds: number; completed: boolean }) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return { ok: true };
  const supabase = await createClient();
  const { data: existing } = await supabase.from("content_progress").select("id, watch_seconds, completed").eq("student_id", user.id).eq("content_item_id", contentItemId).maybeSingle();
  const completed = Boolean(existing?.completed) || data.completed;
  const watch = Math.max(existing?.watch_seconds ?? 0, Math.round(data.watchSeconds));
  // The content_progress_guard trigger rejects locked chapters and only counts a video as completed after real watch time.
  const { data: saved, error } = await supabase.from("content_progress").upsert({ student_id: user.id, content_item_id: contentItemId, last_position: Math.round(data.position), watch_seconds: watch, completed, updated_at: new Date().toISOString() }, { onConflict: "student_id,content_item_id" }).select("completed").single();
  if (error) return { ok: false, completed: false, error: error.message };
  if (saved.completed && !existing?.completed) await logActivity("content.complete", "content_item", contentItemId);
  return { ok: true, completed: saved.completed };
}

/* ---------------- "Mark as done" for notes, PDFs and readings (videos complete by watching) ---------------- */
export async function markItemDone(contentItemId: string, done: boolean): Promise<{ ok: boolean; error?: string }> {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return { ok: false, error: "Your access is read-only." };
  const supabase = await createClient();
  const { data: item } = await supabase.from("content_items").select("id, type, chapter_id").eq("id", contentItemId).maybeSingle();
  if (!item) return { ok: false, error: "This item is not available to you." };
  if (item.type === "video") return { ok: false, error: "Videos are marked done automatically once watched." };
  const { error } = await supabase.from("content_progress").upsert({ student_id: user.id, content_item_id: contentItemId, completed: done, updated_at: new Date().toISOString() }, { onConflict: "student_id,content_item_id" });
  if (error) return { ok: false, error: /locked/i.test(error.message) ? "This chapter is locked." : "Could not save. Try again." };
  if (done) await logActivity("content.complete", "content_item", contentItemId, { manual: true });
  revalidatePath(`/student/subjects`, "layout");
  return { ok: true };
}

/* ---------------- Like / dislike / rating / comment ---------------- */
export async function saveFeedback(contentItemId: string, data: { reaction?: "like" | "dislike" | null; rating?: number | null; comment?: string | null }) {
  const { user } = await getStudentContext();
  const supabase = await createClient();
  const { data: existing } = await supabase.from("content_feedback").select("reaction, rating, comment").eq("student_id", user.id).eq("content_item_id", contentItemId).maybeSingle();
  const row = {
    student_id: user.id,
    content_item_id: contentItemId,
    reaction: data.reaction === undefined ? existing?.reaction ?? null : data.reaction,
    rating: data.rating === undefined ? existing?.rating ?? null : data.rating,
    comment: data.comment === undefined ? existing?.comment ?? null : data.comment?.trim() || null,
  };
  const { error } = await supabase.from("content_feedback").upsert(row, { onConflict: "content_item_id,student_id" });
  if (error) return { ok: false, error: error.message };
  await logActivity("content.feedback", "content_item", contentItemId, { reaction: row.reaction, rating: row.rating });
  return { ok: true, ...row };
}

/* ---------------- Download logging (button only rendered when is_downloadable) ---------------- */
export async function logDownload(contentItemId: string) {
  await logActivity("content.download", "content_item", contentItemId);
  return { ok: true };
}

/* ---------------- Ask faculty to unlock a chapter ---------------- */
export async function requestUnlock(formData: FormData) {
  const { user, enrolment } = await getStudentContext();
  const chapterId = String(formData.get("chapter_id") ?? "");
  const subjectId = String(formData.get("subject_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
  if (!chapterId || !subjectId) return;
  const supabase = await createClient();
  const { data: ch } = await supabase.from("chapters").select("title").eq("id", chapterId).maybeSingle();
  const faculty = await subjectFacultyIds(subjectId, enrolment?.batch_id);
  const targets = faculty.length ? faculty : await adminUserIds();
  await notify(targets, {
    type: "unlock_request",
    title: `Unlock request: ${ch?.title ?? "chapter"}`,
    body: `${user.full_name} (${enrolment?.enrolment_id ?? "student"}) asks to unlock this chapter. ${reason}`,
    link: `/faculty/subjects/${subjectId}`,
    payload: { student_id: user.id, chapter_id: chapterId, subject_id: subjectId, reason },
  });
  await logActivity("chapter.unlock_request", "chapter", chapterId, { reason });
  revalidatePath(`/student/subjects/${subjectId}/chapters/${chapterId}`);
}

/* ---------------- Report a problem with a content item ---------------- */
export async function reportProblem(formData: FormData) {
  const { user, enrolment } = await getStudentContext();
  const contentItemId = String(formData.get("content_item_id") ?? "");
  const subjectId = String(formData.get("subject_id") ?? "");
  const chapterId = String(formData.get("chapter_id") ?? "");
  const issue = String(formData.get("issue") ?? "").trim().slice(0, 1000);
  if (!issue) return;
  const supabase = await createClient();
  await supabase.from("support_tickets").insert({ user_id: user.id, category: "content", subject: `Content problem: ${contentItemId.slice(0, 8)}`, body: `${issue}\n\nChapter: /student/subjects/${subjectId}/chapters/${chapterId}` });
  const faculty = await subjectFacultyIds(subjectId, enrolment?.batch_id);
  await notify(faculty, { type: "content_problem", title: "Content problem reported", body: issue, link: `/faculty/subjects/${subjectId}`, payload: { content_item_id: contentItemId, student_id: user.id } });
  await logActivity("content.report", "content_item", contentItemId, { issue });
  revalidatePath(`/student/subjects/${subjectId}/chapters/${chapterId}`);
}

/* ---------------- In-video quiz checkpoint ---------------- */
export type EmbeddedResult = { score: number; max: number; passed: boolean; perQuestion: Record<string, boolean | null> };

export async function answerEmbeddedQuiz(quizId: string, answers: Record<string, unknown>): Promise<EmbeddedResult | { error: string }> {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return { error: "Read-only account" };
  const admin = tryAdmin();
  const supabase = await createClient();
  const { data: quiz } = await supabase.from("quizzes").select("id, question_ids, is_embedded_in_video").eq("id", quizId).maybeSingle();
  // Only in-video checkpoints are answered here; chapter quizzes go through their own attempt limits and timer.
  if (!quiz || !quiz.is_embedded_in_video) return { error: "Quiz not found" };
  if (!admin) return { error: "Could not record attempt" };
  const ids = quiz.question_ids ?? [];
  const { data: attempt, error } = await admin.from("quiz_attempts").insert({ quiz_id: quizId, student_id: user.id, question_ids: ids, answers: answers as never }).select("id").single();
  if (error || !attempt) return { error: "Could not record attempt" };
  const { data: graded } = await admin.rpc("grade_quiz_attempt", { p_attempt_id: attempt.id });
  const g = (graded ?? {}) as { score?: number; max?: number; passed?: boolean };
  const perQuestion: Record<string, boolean | null> = {};
  if (admin && ids.length) {
    const { data: qs } = await admin.from("question_bank").select("id, type, answer").in("id", ids);
    for (const q of qs ?? []) perQuestion[q.id] = isCorrect(q.type, q.answer, answers[q.id]);
  }
  await logActivity("quiz.checkpoint", "quiz", quizId, { score: g.score, max: g.max });
  return { score: Number(g.score ?? 0), max: Number(g.max ?? 0), passed: Boolean(g.passed), perQuestion };
}

/** Questions for embedded checkpoints (answers stripped). Uses the service role because students cannot read question_bank. */
export async function embeddedQuizQuestions(quizIds: string[]): Promise<Record<string, ClientQuestion[]>> {
  await getStudentContext();
  const out: Record<string, ClientQuestion[]> = {};
  if (!quizIds.length) return out;
  const admin = tryAdmin();
  if (!admin) return out;
  const { data: quizzes } = await admin.from("quizzes").select("id, question_ids, chapter_id").in("id", quizIds);
  for (const q of quizzes ?? []) {
    let ids = q.question_ids ?? [];
    if (!ids.length && q.chapter_id) {
      const { data: pool } = await admin.from("question_bank").select("id").eq("chapter_id", q.chapter_id).is("deleted_at", null).in("type", ["mcq", "true_false"]).limit(3);
      ids = (pool ?? []).map((p) => p.id);
      if (ids.length) await admin.from("quizzes").update({ question_ids: ids }).eq("id", q.id);
    }
    if (!ids.length) continue;
    const { data: qs } = await admin.from("question_bank").select("id, type, marks, difficulty, body").in("id", ids);
    out[q.id] = (qs ?? []).map(toClientQuestion);
  }
  return out;
}
