"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubjectAuthor, requireContentAuthor, chapterSubjectId, fail, okay, type ActionResult } from "@/lib/faculty/guard";
import { pickQuestions, type QuestionBody } from "@/lib/faculty/questions";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as Error).message); }
};
const uuid = z.string().uuid();

const quizSchema = z.object({
  id: uuid.optional(),
  title: z.string().min(3).max(200),
  subject_id: uuid,
  chapter_id: uuid.nullable().default(null),
  mode: z.enum(["rules", "explicit"]).default("rules"),
  selection_rules: z.object({ count: z.coerce.number().int().min(1).max(100).default(5), difficulty: z.object({ easy: z.coerce.number().int().min(0).default(0), medium: z.coerce.number().int().min(0).default(0), hard: z.coerce.number().int().min(0).default(0) }).default({ easy: 0, medium: 0, hard: 0 }), chapter_ids: z.array(uuid).default([]) }).default({ count: 5, difficulty: { easy: 0, medium: 0, hard: 0 }, chapter_ids: [] }),
  question_ids: z.array(uuid).max(200).default([]),
  randomise: z.boolean().default(true),
  attempts_allowed: z.coerce.number().int().min(1).max(99).default(3),
  pass_percent: z.coerce.number().min(0).max(100).default(40),
  time_limit_minutes: z.coerce.number().int().min(1).max(600).nullable().default(null),
  /** Optional due date (IST, end of day); shown on learners' and teachers' calendars. */
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  /** chapter_end gates the next chapter; term = term/internal assessment; practice = other, optional. Video checkpoints come from is_embedded_in_video. */
  quiz_type: z.enum(["chapter_end", "term", "practice"]).default("chapter_end"),
  is_embedded_in_video: z.boolean().default(false),
  content_item_id: uuid.nullable().default(null),
  video_timestamp: z.coerce.number().int().min(0).nullable().default(null),
  published: z.boolean().default(false),
}).superRefine((q, ctx) => {
  if (q.mode === "explicit" && q.question_ids.length === 0) ctx.addIssue({ code: "custom", path: ["question_ids"], message: "Pick at least one question" });
  if (q.is_embedded_in_video && !q.content_item_id) ctx.addIssue({ code: "custom", path: ["content_item_id"], message: "Choose the video to embed in" });
  if (!q.is_embedded_in_video && q.quiz_type === "chapter_end" && !q.chapter_id) ctx.addIssue({ code: "custom", path: ["chapter_id"], message: "An end-of-chapter quiz needs a chapter (Scope)" });
});
export type QuizInput = z.infer<typeof quizSchema>;

export async function saveQuiz(input: unknown) {
  return wrap(async () => {
    const q = quizSchema.parse(input);
    const user = await requireContentAuthor(); await assertSubjectAuthor(q.subject_id);
    if (q.chapter_id && (await chapterSubjectId(q.chapter_id)) !== q.subject_id) return fail("Chapter is not in this subject");
    const supabase = await createClient();
    const row = {
      title: q.title, subject_id: q.subject_id, chapter_id: q.chapter_id, selection_rules: { ...q.selection_rules, mode: q.mode }, question_ids: q.mode === "explicit" ? q.question_ids : [],
      randomise: q.randomise, attempts_allowed: q.attempts_allowed, pass_percent: q.pass_percent, time_limit_minutes: q.time_limit_minutes, due_at: q.due_date ? `${q.due_date}T23:59:00+05:30` : null,
      quiz_type: q.is_embedded_in_video ? "video_checkpoint" : q.quiz_type,
      is_embedded_in_video: q.is_embedded_in_video, content_item_id: q.is_embedded_in_video ? q.content_item_id : null, video_timestamp: q.is_embedded_in_video ? q.video_timestamp ?? 0 : null, published: q.published,
    };
    if (q.id) {
      const { error } = await supabase.from("quizzes").update(row).eq("id", q.id);
      if (error) return fail(error.message);
      await logActivity(q.published ? "quiz.publish" : "quiz.update", "quiz", q.id, { title: q.title });
      revalidatePath("/faculty/quizzes"); revalidatePath(`/faculty/quizzes/${q.id}`);
      return okay({ id: q.id });
    }
    const { data, error } = await supabase.from("quizzes").insert({ ...row, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    await logActivity(q.published ? "quiz.publish" : "quiz.create", "quiz", data.id, { title: q.title });
    revalidatePath("/faculty/quizzes");
    return okay({ id: data.id });
  });
}

export async function publishQuiz(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, published: z.boolean() }).parse(input);
    await requireContentAuthor();
    const supabase = await createClient();
    const { error } = await supabase.from("quizzes").update({ published: p.published }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity(p.published ? "quiz.publish" : "quiz.unpublish", "quiz", p.id);
    revalidatePath("/faculty/quizzes"); revalidatePath(`/faculty/quizzes/${p.id}`);
    return okay();
  });
}

export async function deleteQuiz(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireContentAuthor();
    const supabase = await createClient();
    const { error } = await supabase.from("quizzes").delete().eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("quiz.delete", "quiz", p.id);
    revalidatePath("/faculty/quizzes");
    return okay();
  });
}

/** Server-side preview: resolves the questions a student would get for this configuration. */
export async function previewQuiz(input: unknown) {
  return wrap(async () => {
    const q = quizSchema.parse(input);
    await requireContentAuthor(); await assertSubjectAuthor(q.subject_id);
    const supabase = await createClient();
    let query = supabase.from("question_bank").select("id, type, difficulty, chapter_id, marks, body").eq("subject_id", q.subject_id).is("deleted_at", null).eq("exam_only", false).in("type", ["mcq", "true_false", "match", "short"]);
    if (q.mode === "explicit") query = query.in("id", q.question_ids);
    else if (q.chapter_id && q.selection_rules.chapter_ids.length === 0) query = query.eq("chapter_id", q.chapter_id);
    const { data } = await query.limit(1000);
    const pool = data ?? [];
    const picked = q.mode === "explicit" ? pool : pickQuestions(pool, q.selection_rules);
    return okay(picked.map((p) => ({ id: p.id, type: p.type, difficulty: p.difficulty, marks: Number(p.marks), text: (p.body as QuestionBody).text, options: (p.body as QuestionBody).options ?? [] })));
  });
}
