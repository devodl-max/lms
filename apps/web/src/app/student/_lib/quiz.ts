/**
 * Question formats used by chapter quizzes.
 *
 * One format with the faculty editor (lib/faculty/questions.ts), normalised by migration 0018:
 * question_bank.body: { text: string; options?: { key, text }[]; pairs?: { left: string; right: string }[]; image_url?: string }
 * question_bank.answer:
 *   mcq        -> { correct: string[] }          option keys (single or multi)
 *   true_false -> { correct: ["true"] | ["false"] }
 *   match      -> { pairs: { [left]: right } }
 *   short      -> { correct: string[] }          accepted answers, case-insensitive
 *   long       -> manually graded (not auto-scored)
 *
 * quiz_attempts.answers: { [question_id]: given } where given mirrors the shape above
 * (option key for mcq / true_false, object for match, string for short/long).
 */
import type { Tables } from "@/lib/db/types";

export type QuestionOption = { key: string; text: string };
export type QuestionBody = { text: string; options?: QuestionOption[]; pairs?: { left: string; right: string }[]; image_url?: string };
export type QuestionType = Tables<"question_bank">["type"];

export type ClientQuestion = {
  id: string;
  type: QuestionType;
  marks: number;
  difficulty: string;
  body: QuestionBody;
  /** shuffled right-hand options for match questions */
  rights?: string[];
};

export type SelectionRules = { count?: number; difficulty?: Record<string, number>; chapter_ids?: string[] };

export function toClientQuestion(q: Pick<Tables<"question_bank">, "id" | "type" | "marks" | "difficulty" | "body">): ClientQuestion {
  const raw = (q.body && typeof q.body === "object" ? q.body : { text: "" }) as Omit<QuestionBody, "options"> & { options?: unknown[] };
  // Tolerate legacy shapes: plain strings (key = index) and { id, text }.
  const options: QuestionOption[] = (raw.options ?? []).map((o, i) =>
    typeof o === "string" ? { key: String(i), text: o } : { key: String((o as { key?: unknown; id?: unknown }).key ?? (o as { id?: unknown }).id ?? i), text: String((o as { text?: unknown }).text ?? "") },
  );
  const body: QuestionBody = { ...raw, options };
  const cq: ClientQuestion = { id: q.id, type: q.type, marks: Number(q.marks ?? 1), difficulty: q.difficulty, body };
  if (q.type === "true_false" && !options.length) cq.body = { ...body, options: [{ key: "true", text: "True" }, { key: "false", text: "False" }] };
  if (q.type === "match" && body.pairs?.length) cq.rights = shuffle(body.pairs.map((p) => p.right));
  return cq;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Pick question ids for a quiz according to its selection rules. */
export function selectQuestionIds(quiz: Pick<Tables<"quizzes">, "question_ids" | "selection_rules" | "randomise">, pool: Pick<Tables<"question_bank">, "id" | "difficulty">[]): string[] {
  if (quiz.question_ids && quiz.question_ids.length) return quiz.randomise ? shuffle(quiz.question_ids) : quiz.question_ids;
  const rules = (quiz.selection_rules && typeof quiz.selection_rules === "object" ? quiz.selection_rules : {}) as SelectionRules;
  const count = Math.max(1, Number(rules.count ?? 5));
  const byDiff = rules.difficulty ?? {};
  const chosen: string[] = [];
  const remaining = shuffle(pool);
  for (const [diff, n] of Object.entries(byDiff)) {
    const take = remaining.filter((q) => q.difficulty === diff && !chosen.includes(q.id)).slice(0, Number(n));
    chosen.push(...take.map((q) => q.id));
  }
  for (const q of remaining) {
    if (chosen.length >= count) break;
    if (!chosen.includes(q.id)) chosen.push(q.id);
  }
  return chosen.slice(0, count);
}

/** Whether a given answer matches the stored answer (mirrors grade_quiz_attempt for per-question feedback). */
export function isCorrect(type: QuestionType, answer: unknown, given: unknown): boolean | null {
  const a = (answer && typeof answer === "object" ? answer : {}) as { correct?: unknown; pairs?: Record<string, string> };
  if (given === undefined || given === null || given === "") return false;
  if (type === "mcq" || type === "true_false") {
    const correct = Array.isArray(a.correct) ? a.correct : [a.correct];
    const norm = (v: unknown) => String(v).toLowerCase();
    if (Array.isArray(given)) return given.length === correct.length && given.every((g) => correct.map(norm).includes(norm(g)));
    return correct.map(norm).includes(norm(given));
  }
  if (type === "match") {
    const want = a.pairs ?? {};
    const got = (given && typeof given === "object" ? given : {}) as Record<string, string>;
    return Object.keys(want).every((k) => want[k] === got[k]) && Object.keys(want).length === Object.keys(got).length;
  }
  if (type === "short") {
    const correct = (Array.isArray(a.correct) ? a.correct : []).map((s) => String(s).trim().toLowerCase());
    return correct.includes(String(given).trim().toLowerCase());
  }
  return null; // long answers are not auto-graded
}
