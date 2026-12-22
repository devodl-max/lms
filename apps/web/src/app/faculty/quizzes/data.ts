import "server-only";
import { istDayKey } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import type { BuilderData } from "./quiz-builder";
import type { QuizInput } from "./actions";

/** Loads subjects, chapters, objective questions and video items the quiz builder needs. */
export async function loadBuilderData(quizId?: string, subjectsOverride?: { id: string; code: string; name: string }[]): Promise<BuilderData> {
  // Faculty: their assigned subjects. OL Cell (admin routes): the subjects passed in.
  const subjects = subjectsOverride ?? (await myDistinctSubjects());
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  if (ids.length === 0) return { subjects: [], chapters: [], questions: [], videos: [], quiz: null };
  const [{ data: chapters }, { data: questions }, { data: videos }, quizRes] = await Promise.all([
    supabase.from("chapters").select("id, title, order, module:modules!inner(subject_id, title, order)").in("module.subject_id", ids),
    supabase.from("question_bank").select("id, subject_id, chapter_id, type, difficulty, marks, body").in("subject_id", ids).is("deleted_at", null).eq("exam_only", false).in("type", ["mcq", "true_false", "match", "short"]).order("created_at", { ascending: false }).limit(1500),
    supabase.from("content_items").select("id, title, chapter_id, chapter:chapters!inner(module:modules!inner(subject_id))").eq("type", "video").is("deleted_at", null).in("chapter.module.subject_id", ids),
    quizId ? supabase.from("quizzes").select("*").eq("id", quizId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const q = quizRes.data;
  const rules = (q?.selection_rules ?? {}) as { count?: number; difficulty?: { easy?: number; medium?: number; hard?: number }; chapter_ids?: string[]; mode?: "rules" | "explicit" };
  const quiz: BuilderData["quiz"] = q ? {
    id: q.id, title: q.title, subject_id: q.subject_id ?? (chapters ?? []).find((c) => c.id === q.chapter_id)?.module?.subject_id ?? "", chapter_id: q.chapter_id,
    mode: rules.mode ?? ((q.question_ids ?? []).length ? "explicit" : "rules"),
    selection_rules: { count: rules.count ?? 5, difficulty: { easy: rules.difficulty?.easy ?? 0, medium: rules.difficulty?.medium ?? 0, hard: rules.difficulty?.hard ?? 0 }, chapter_ids: rules.chapter_ids ?? [] },
    question_ids: q.question_ids ?? [], randomise: q.randomise, attempts_allowed: q.attempts_allowed, pass_percent: Number(q.pass_percent), time_limit_minutes: q.time_limit_minutes, due_date: q.due_at ? istDayKey(q.due_at) : null,
    quiz_type: (q.quiz_type === "term" || q.quiz_type === "practice" ? q.quiz_type : "chapter_end") as QuizInput["quiz_type"],
    is_embedded_in_video: q.is_embedded_in_video, content_item_id: q.content_item_id, video_timestamp: q.video_timestamp, published: q.published,
  } satisfies Partial<QuizInput> & { id: string } : null;
  return {
    subjects: subjects.map((s) => ({ id: s.id, code: s.code, name: s.name })),
    chapters: (chapters ?? []).sort((a, b) => (a.module?.order ?? 0) - (b.module?.order ?? 0) || a.order - b.order).map((c) => ({ id: c.id, title: c.title, subject_id: c.module?.subject_id ?? "", module: c.module?.title ?? "" })),
    questions: (questions ?? []).map((x) => ({ id: x.id, subject_id: x.subject_id, chapter_id: x.chapter_id, type: x.type, difficulty: x.difficulty, marks: Number(x.marks), text: ((x.body as { text?: string })?.text ?? "").slice(0, 160) })),
    videos: (videos ?? []).map((v) => ({ id: v.id, title: v.title, chapter_id: v.chapter_id, subject_id: v.chapter?.module?.subject_id ?? "" })),
    quiz,
  };
}
