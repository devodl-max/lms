/** Question-paper rules shared by the builder (browser) and the server. No data access here. */
export type QpStatus = "draft" | "in_evaluation" | "changes_requested" | "evaluated" | "approved";
export type QpQuestion = { id?: string; type: "objective" | "subjective"; text: string; options: { id: string; text: string }[]; correct: string[]; model_answer: string; marks: number; co_id: string | null };
export type QpSection = { id?: string; title: string; instructions: string; attempt_count: number | null; questions: QpQuestion[] };
export type QpPaper = { id?: string; subject_id: string; title: string; duration_minutes: number; instructions: string; sections: QpSection[] };

export const QP_STATUS: Record<QpStatus, { label: string; step: number }> = {
  draft: { label: "Draft", step: 0 }, changes_requested: { label: "Changes requested", step: 0 }, in_evaluation: { label: "With evaluator", step: 1 }, evaluated: { label: "With super admin", step: 2 }, approved: { label: "Approved and sealed", step: 3 },
};
export const QP_STEPS = ["Teacher sets", "Evaluator checks", "Super admin approves", "Sealed"];

const round = (n: number) => Math.round(n * 100) / 100;
/** Marks a learner can score in a section: "attempt any 5" counts five questions, otherwise all of them. */
export function sectionMarks(s: Pick<QpSection, "attempt_count" | "questions">): number {
  const marks = s.questions.map((q) => Number(q.marks) || 0);
  if (!s.attempt_count || s.attempt_count >= marks.length) return round(marks.reduce((a, b) => a + b, 0));
  return round([...marks].sort((a, b) => b - a).slice(0, s.attempt_count).reduce((a, b) => a + b, 0));
}
export const paperMarks = (p: Pick<QpPaper, "sections">) => round(p.sections.reduce((t, s) => t + sectionMarks(s), 0));
export const sectionRule = (s: Pick<QpSection, "attempt_count" | "questions">) => (s.attempt_count && s.attempt_count < s.questions.length ? `Attempt any ${s.attempt_count} of ${s.questions.length} questions` : "Attempt all questions");

/** Everything that must be right before a paper can go to the evaluator. */
export function paperIssues(p: QpPaper): string[] {
  const out: string[] = [];
  if (p.title.trim().length < 3) out.push("Give the paper a title");
  if (!p.sections.length) out.push("Add at least one section");
  let n = 0;
  p.sections.forEach((s, si) => {
    const name = s.title.trim() || `Section ${si + 1}`;
    if (!s.questions.length) out.push(`${name}: add at least one question`);
    if (s.attempt_count && s.attempt_count > s.questions.length) out.push(`${name}: learners are asked to attempt ${s.attempt_count}, but it has ${s.questions.length} question(s)`);
    if (s.attempt_count && s.attempt_count < s.questions.length && new Set(s.questions.map((q) => Number(q.marks))).size > 1) out.push(`${name}: with a choice of questions, every question must carry the same marks`);
    for (const q of s.questions) {
      n++;
      if (q.text.trim().length < 5) out.push(`Question ${n}: write the question`);
      if (!(Number(q.marks) > 0)) out.push(`Question ${n}: assign marks`);
      if (!q.co_id) out.push(`Question ${n}: choose a course outcome (CO)`);
      if (q.type === "objective") {
        if (q.options.length < 2 || q.options.some((o) => !o.text.trim())) out.push(`Question ${n}: fill in every option`);
        if (!q.correct.length || q.correct.some((c) => !q.options.some((o) => o.id === c))) out.push(`Question ${n}: mark the correct option`);
      }
    }
  });
  return out;
}
