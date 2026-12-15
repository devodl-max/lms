import { z } from "zod";

/** Question body/answer shapes stored in question_bank.body / .answer (shared by bank, quizzes, papers, analytics). */
export const QUESTION_TYPES = ["mcq", "true_false", "match", "short", "long", "file_upload"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type QuestionBody = {
  text: string;
  options?: { key: string; text: string }[]; // mcq
  pairs?: { left: string; right: string }[]; // match
};
export type QuestionAnswer = {
  correct?: string[]; // mcq keys | ["true"] | accepted short answers
  pairs?: Record<string, string>; // match left -> right
  model?: string; // long
  rubric_hint?: string; // long
};

export const questionSchema = z.object({
  id: z.string().uuid().optional(),
  subject_id: z.string().uuid(),
  chapter_id: z.string().uuid().nullable().optional(),
  type: z.enum(QUESTION_TYPES),
  difficulty: z.enum(DIFFICULTIES).default("medium"),
  marks: z.coerce.number().min(0).max(100).default(1),
  tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  text: z.string().min(3, "Question text is required").max(5000),
  options: z.array(z.object({ key: z.string(), text: z.string() })).optional(),
  correct: z.array(z.string()).optional(),
  pairs: z.array(z.object({ left: z.string(), right: z.string() })).optional(),
  model: z.string().optional(),
  rubric_hint: z.string().optional(),
}).superRefine((q, ctx) => {
  if (q.type === "mcq") {
    const opts = (q.options ?? []).filter((o) => o.text.trim());
    if (opts.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "At least two options" });
    if (!q.correct?.length) ctx.addIssue({ code: "custom", path: ["correct"], message: "Mark at least one correct option" });
  }
  if (q.type === "true_false" && !["true", "false"].includes(q.correct?.[0] ?? "")) ctx.addIssue({ code: "custom", path: ["correct"], message: "Choose True or False" });
  if (q.type === "match" && (q.pairs ?? []).filter((p) => p.left.trim() && p.right.trim()).length < 2) ctx.addIssue({ code: "custom", path: ["pairs"], message: "At least two pairs" });
  if (q.type === "short" && !(q.correct ?? []).some((c) => c.trim())) ctx.addIssue({ code: "custom", path: ["correct"], message: "Add at least one accepted answer" });
});
export type QuestionInput = z.infer<typeof questionSchema>;

export function toBodyAnswer(q: QuestionInput): { body: QuestionBody; answer: QuestionAnswer } {
  const body: QuestionBody = { text: q.text.trim() };
  const answer: QuestionAnswer = {};
  if (q.type === "mcq") {
    body.options = (q.options ?? []).filter((o) => o.text.trim()).map((o) => ({ key: o.key, text: o.text.trim() }));
    answer.correct = q.correct ?? [];
  } else if (q.type === "true_false") answer.correct = [q.correct?.[0] ?? "true"];
  else if (q.type === "match") {
    body.pairs = (q.pairs ?? []).filter((p) => p.left.trim() && p.right.trim());
    answer.pairs = Object.fromEntries(body.pairs.map((p) => [p.left.trim(), p.right.trim()]));
  } else if (q.type === "short") answer.correct = (q.correct ?? []).map((c) => c.trim()).filter(Boolean);
  else if (q.type === "long") { answer.model = q.model ?? ""; answer.rubric_hint = q.rubric_hint ?? ""; }
  return { body, answer };
}

/** Mirrors grade_quiz_attempt() in SQL for per-question analytics. */
export function isCorrect(type: string, answer: QuestionAnswer | null, given: unknown): boolean | null {
  if (given == null) return false;
  if (type === "mcq" || type === "true_false") {
    const correct = answer?.correct ?? [];
    const g = Array.isArray(given) ? (given as string[]) : [String(given)];
    return g.length === correct.length && g.every((x) => correct.includes(x));
  }
  if (type === "match") return JSON.stringify(given) === JSON.stringify(answer?.pairs ?? {});
  if (type === "short") return (answer?.correct ?? []).some((c) => c.trim().toLowerCase() === String(given).trim().toLowerCase());
  return null; // subjective
}

export const TYPE_LABEL: Record<QuestionType, string> = { mcq: "MCQ", true_false: "True / False", match: "Match", short: "Short answer", long: "Long answer", file_upload: "File upload" };

/** Picks `count` random questions matching difficulty mix and chapter coverage. Returns ids (may be fewer if the bank is small). */
export function pickQuestions<T extends { id: string; difficulty: string; chapter_id: string | null }>(pool: T[], rule: { count: number; difficulty?: Partial<Record<Difficulty, number>>; chapter_ids?: string[] }, exclude: Set<string> = new Set()): T[] {
  const shuffle = <X,>(a: X[]) => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
  let base = pool.filter((q) => !exclude.has(q.id));
  if (rule.chapter_ids?.length) base = base.filter((q) => q.chapter_id && rule.chapter_ids!.includes(q.chapter_id));
  const picked: T[] = [];
  const mix = rule.difficulty ?? {};
  const wanted = DIFFICULTIES.map((d) => [d, Number(mix[d] ?? 0)] as const).filter(([, n]) => n > 0);
  // Round-robin across chapters inside each difficulty bucket for coverage.
  const take = (cands: T[], n: number) => {
    const byChapter = new Map<string, T[]>();
    shuffle(cands).forEach((q) => { const k = q.chapter_id ?? "none"; byChapter.set(k, [...(byChapter.get(k) ?? []), q]); });
    const lists = [...byChapter.values()];
    let i = 0;
    while (picked.length < rule.count && n > 0 && lists.some((l) => l.length)) {
      const l = lists[i % lists.length];
      const q = l.shift();
      if (q) { picked.push(q); n--; }
      i++;
    }
  };
  for (const [d, n] of wanted) take(base.filter((q) => q.difficulty === d && !picked.includes(q)), n);
  if (picked.length < rule.count) take(base.filter((q) => !picked.includes(q)), rule.count - picked.length);
  return picked.slice(0, rule.count);
}
