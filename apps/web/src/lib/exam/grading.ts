/**
 * Tolerant objective grading used alongside the DB function `auto_grade_exam_attempt`.
 * The DB function does a strict jsonb equality; this one also accepts option indices,
 * letters (A/B/C), case-insensitive strings and boolean/"true" forms so that papers
 * authored with any of the documented `answer` shapes grade correctly.
 */
import type { Json } from "@/lib/db/types";
import { asRecord, isObjective, optionValue, type AnswerMap, type AnswerValue, type MatchPair, type QuestionOption } from "./types";

export type GradableQuestion = { id: string; type: string; marks: number | string | null; body: Json; answer: Json | null };

function norm(v: unknown): string {
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v ?? "").trim().toLowerCase();
}

/** All accepted representations of one option: its value, label, index and letter. */
function optionForms(options: QuestionOption[] | undefined, idx: number): string[] {
  const o = options?.[idx];
  if (o === undefined) return [String(idx)];
  const forms = new Set<string>([String(idx), String.fromCharCode(65 + idx).toLowerCase(), norm(optionValue(o))]);
  if (typeof o === "object") {
    for (const k of ["id", "key", "text", "label"] as const) if (o[k]) forms.add(norm(o[k]));
  }
  return [...forms];
}

export function gradeQuestion(q: GradableQuestion, given: AnswerValue | undefined): { correct: boolean; score: number } {
  const marks = Number(q.marks ?? 1);
  if (!isObjective(q.type) || given === undefined || given === null || given === "") return { correct: false, score: 0 };
  const body = asRecord(q.body);
  const ans = asRecord(q.answer);
  const options = (Array.isArray(body.options) ? body.options : q.type === "true_false" ? ["True", "False"] : []) as QuestionOption[];

  if (q.type === "mcq" || q.type === "true_false") {
    const correctRaw = ans.correct ?? ans.value ?? ans.answer;
    const correctList = Array.isArray(correctRaw) ? correctRaw : correctRaw === undefined ? [] : [correctRaw];
    if (!correctList.length) return { correct: false, score: 0 };
    // Expand each correct item into every accepted form.
    const accepted = new Set<string>();
    for (const c of correctList) {
      const n = norm(c);
      accepted.add(n);
      if (q.type === "true_false") {
        if (["true", "t", "yes", "1", "0"].includes(n) && n !== "0") accepted.add("true");
        if (["false", "f", "no", "0"].includes(n)) accepted.add("false");
      }
      const idx = typeof c === "number" ? c : /^\d+$/.test(n) ? Number(n) : /^[a-h]$/.test(n) ? n.charCodeAt(0) - 97 : options.findIndex((o) => norm(optionValue(o)) === n || norm(typeof o === "object" ? (o.text ?? o.label ?? "") : o) === n);
      if (idx >= 0 && idx < Math.max(options.length, 2)) optionForms(options, idx).forEach((f) => accepted.add(f));
    }
    const g = norm(given);
    const givenForms = new Set<string>([g]);
    if (q.type === "true_false") {
      if (["true", "t", "yes"].includes(g)) givenForms.add("true").add("0");
      if (["false", "f", "no"].includes(g)) givenForms.add("false").add("1");
    }
    const gIdx = options.findIndex((o) => norm(optionValue(o)) === g);
    if (gIdx >= 0) optionForms(options, gIdx).forEach((f) => givenForms.add(f));
    const correct = [...givenForms].some((f) => accepted.has(f));
    return { correct, score: correct ? marks : 0 };
  }

  if (q.type === "match") {
    const pairsRaw = ans.pairs ?? body.pairs;
    let key: Record<string, string> = {};
    if (Array.isArray(pairsRaw)) key = Object.fromEntries((pairsRaw as MatchPair[]).filter((p) => p && p.left !== undefined).map((p) => [norm(p.left), norm(p.right)]));
    else if (pairsRaw && typeof pairsRaw === "object") key = Object.fromEntries(Object.entries(pairsRaw as Record<string, unknown>).map(([k, v]) => [norm(k), norm(v)]));
    const g = typeof given === "object" && given !== null && !("path" in given) ? (given as Record<string, string>) : {};
    const keys = Object.keys(key);
    if (!keys.length) return { correct: false, score: 0 };
    const hits = keys.filter((k) => norm(g[k] ?? g[Object.keys(g).find((gk) => norm(gk) === k) ?? ""]) === key[k]).length;
    // Partial credit per correct pair; full marks only when every pair matches.
    const score = Math.round((marks * hits) / keys.length * 100) / 100;
    return { correct: hits === keys.length, score };
  }
  return { correct: false, score: 0 };
}

export function gradeObjective(questions: GradableQuestion[], answers: AnswerMap) {
  const perQuestion: Record<string, { correct: boolean; score: number; max: number }> = {};
  let total = 0;
  let maxObjective = 0;
  for (const q of questions) {
    if (!isObjective(q.type)) continue;
    const r = gradeQuestion(q, answers[q.id]);
    perQuestion[q.id] = { ...r, max: Number(q.marks ?? 1) };
    total += r.score;
    maxObjective += Number(q.marks ?? 1);
  }
  return { total: Math.round(total * 100) / 100, maxObjective, perQuestion };
}
