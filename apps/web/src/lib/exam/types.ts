/**
 * Shared exam-engine types used by the student exam room, evaluator and proctor workspaces.
 *
 * Canonical JSON shapes (see docs/ASSUMPTIONS.md "Exam engine"):
 *  question_bank.body   : { text, options?: (string | {id?,key?,text?,label?})[], pairs?: {left,right}[], rubric?, image_url? }
 *  question_bank.answer : { correct?: value | value[] (option value, index or letter), pairs?: {left:right} | {left,right}[], rubric?, model? }
 *  exam_attempts.answers: { [question_id]: AnswerValue }
 *    mcq/true_false -> option value (string) or boolean      match -> { [left]: right }
 *    short          -> string                                 long  -> HTML string (limited tags)
 *    file_upload    -> { path, name, size, type }
 *  exam_attempts.scratchpad_data: { strokes: Stroke[], notes: string, marked: string[] }
 *  exam_attempts.flags / proctoring_sessions.flags: AttemptFlag[]
 */
import type { Json } from "@/lib/db/types";

export type QuestionType = "mcq" | "true_false" | "match" | "short" | "long" | "file_upload";

export type QuestionOption = string | { id?: string; key?: string; text?: string; label?: string };
export type MatchPair = { left: string; right: string };

export type QuestionBody = {
  text?: string;
  options?: QuestionOption[];
  pairs?: MatchPair[];
  rubric?: string;
  image_url?: string;
  hint?: string;
};

/** Question as sent to the student's browser: no answer key. */
export type RoomQuestion = {
  id: string;
  type: QuestionType;
  marks: number;
  difficulty: string;
  body: QuestionBody;
  /** Right-hand side options for match questions (shuffled server-side). */
  rightOptions?: string[];
};

export type FileAnswer = { path: string; name: string; size: number; type?: string };
export type AnswerValue = string | boolean | number | Record<string, string> | FileAnswer | null;
export type AnswerMap = Record<string, AnswerValue>;

export type Stroke = { color: string; width: number; erase?: boolean; points: [number, number][] };
export type ScratchpadData = { strokes: Stroke[]; notes: string; marked: string[]; updatedAt?: string };

export type FlagSeverity = "low" | "medium" | "high";
export type FlagType =
  | "tab_switch"
  | "multiple_faces"
  | "no_face"
  | "gaze_away"
  | "audio_detected"
  | "phone_detected"
  | "object_detected"
  | "screen_share_stopped"
  | "multiple_monitors"
  | "ai_unavailable"
  | "fullscreen_exit"
  | "terminated"
  | "identity_failed"
  | "note";

export type AttemptFlag = {
  id: string;
  type: FlagType | string;
  severity: FlagSeverity;
  at: string;
  /** Seconds since attempt start, when known. */
  t?: number;
  note?: string;
  /** Who produced it: the browser client, AI monitoring (adapter), or a proctor. */
  source?: "client" | "ai" | "proctor" | "system";
  meta?: Record<string, unknown>;
};

export type ProctorNote = { at: string; by: string; by_name?: string; note: string };

export type IdentityCheck = {
  photo_ref?: string;
  id_ref?: string;
  face_match_score?: number;
  passed?: boolean;
  liveness_passed?: boolean;
  aadhaar_verified?: boolean;
  verified_at?: string;
  /** In-app proctoring: how the face match was made and against which reference photo. */
  method?: "browser" | "vendor" | "simulated";
  reference_ref?: string | null;
  match_distance?: number | null;
  /** Set when the face did not match (or no reference exists): the student uploaded a government ID and accepted
   * that the proctor's decision on their identity is final. */
  review_ack_at?: string;
};

export type DeviceInfo = {
  ua?: string;
  platform?: string;
  screen?: { w: number; h: number; dpr?: number };
  fullscreen?: boolean;
  camera?: boolean;
  mic?: boolean;
  online?: boolean;
  timezone?: string;
  language?: string;
  cores?: number;
  fingerprint?: string;
};

export const ATTEMPT_STATUS = ["not_started", "in_progress", "submitted", "terminated", "auto_submitted"] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUS)[number];

export const SEVERITY_WEIGHT: Record<FlagSeverity, number> = { low: 3, medium: 8, high: 20 };

export const FLAG_LABEL: Record<string, string> = {
  tab_switch: "Tab / window switch",
  multiple_faces: "Multiple faces",
  no_face: "No face in frame",
  gaze_away: "Gaze away (eye-tracking)",
  audio_detected: "Audio detected",
  phone_detected: "Phone detected",
  object_detected: "Book / notes detected",
  screen_share_stopped: "Screen sharing stopped",
  multiple_monitors: "Second monitor connected",
  ai_unavailable: "AI monitoring unavailable",
  fullscreen_exit: "Left full screen",
  terminated: "Terminated by proctor",
  identity_failed: "Identity check failed",
  note: "Proctor note",
};

export const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: "Multiple choice",
  true_false: "True / False",
  match: "Match the following",
  short: "Short answer",
  long: "Long answer",
  file_upload: "File upload",
};

export const OBJECTIVE_TYPES: QuestionType[] = ["mcq", "true_false", "match"];
export const SUBJECTIVE_TYPES: QuestionType[] = ["short", "long", "file_upload"];

export function isObjective(t: string) {
  return (OBJECTIVE_TYPES as string[]).includes(t);
}

export function optionValue(o: QuestionOption): string {
  if (typeof o === "string") return o;
  return o.id ?? o.key ?? o.text ?? o.label ?? "";
}
export function optionLabel(o: QuestionOption): string {
  if (typeof o === "string") return o;
  return o.text ?? o.label ?? o.id ?? o.key ?? "";
}

export function asRecord(j: Json | null | undefined): Record<string, Json | undefined> {
  return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, Json | undefined>) : {};
}
export function asArray<T = Json>(j: Json | null | undefined): T[] {
  return Array.isArray(j) ? (j as T[]) : [];
}

export function parseScratchpad(j: Json | null | undefined): ScratchpadData {
  const r = asRecord(j);
  return {
    strokes: asArray<Stroke>(r.strokes).filter((s) => s && Array.isArray(s.points)),
    notes: typeof r.notes === "string" ? r.notes : "",
    marked: asArray<string>(r.marked).filter((m) => typeof m === "string"),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : undefined,
  };
}

export function parseFlags(j: Json | null | undefined): AttemptFlag[] {
  return asArray<AttemptFlag>(j).filter((f) => f && typeof f === "object" && typeof f.type === "string");
}

/** Short, non-identifying code shown to evaluators / proctors instead of the student's name. */
export function attemptCode(attemptId: string) {
  return attemptId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** Deterministic shuffle so the same attempt always sees the same order. */
export function seededShuffle<T>(arr: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const j = h % (i + 1);
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** Strip the answer key from a question_bank row and shape it for the browser. */
export function toRoomQuestion(row: { id: string; type: string; marks: number | string | null; difficulty: string | null; body: Json }, seed: string): RoomQuestion {
  const body = asRecord(row.body) as QuestionBody;
  const q: RoomQuestion = {
    id: row.id,
    type: row.type as QuestionType,
    marks: Number(row.marks ?? 1),
    difficulty: row.difficulty ?? "medium",
    body: { text: body.text, options: body.options, pairs: body.pairs, image_url: body.image_url, hint: body.hint },
  };
  if (q.type === "match" && Array.isArray(body.pairs)) {
    q.rightOptions = seededShuffle(body.pairs.map((p) => p.right), seed + row.id);
  }
  if (q.type === "true_false" && !q.body.options?.length) q.body.options = ["True", "False"];
  return q;
}

const ANSWER_TAGS = new Set(["b", "strong", "i", "em", "u", "br", "p", "ul", "ol", "li", "div", "span", "sub", "sup"]);

/**
 * Renders a learner's rich-text answer safely for evaluators. Tokenising, not pattern-stripping: allowed tags are
 * re-emitted bare (no attributes at all, so no event handlers, styles or URLs), every other tag is dropped, and all
 * text between tags is escaped — so fragments like "<scr<x>ipt>" can never reassemble into markup.
 */
export function sanitizeAnswerHtml(html: string) {
  const esc = (t: string) => t.replace(/&(?![a-zA-Z]+;|#\d+;|#x[0-9a-fA-F]+;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const src = html.replace(/<(script|style|iframe|object|embed|template|noscript|textarea|title)\b[\s\S]*?<\/\1\s*>/gi, "");
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*>/g;
  let out = "", last = 0;
  for (let m = tag.exec(src); m; m = tag.exec(src)) {
    out += esc(src.slice(last, m.index));
    const name = m[2].toLowerCase();
    if (ANSWER_TAGS.has(name)) out += name === "br" ? "<br>" : `<${m[1]}${name}>`;
    last = tag.lastIndex;
  }
  return out + esc(src.slice(last));
}

/** Plain-text preview of any answer value (for lists and CSV). */
export function answerPreview(v: AnswerValue | undefined, max = 80) {
  if (v === null || v === undefined || v === "") return "";
  let s: string;
  if (typeof v === "string") s = v.replace(/<[^>]+>/g, " ");
  else if (typeof v === "boolean" || typeof v === "number") s = String(v);
  else if ("path" in v && typeof v.path === "string") s = `File: ${(v as FileAnswer).name}`;
  else s = Object.entries(v).map(([k, val]) => `${k} → ${val}`).join("; ");
  s = s.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** Absolute time of a flag; seeded flags may only carry `t` (seconds since start). */
export function flagTime(f: { at?: string; t?: number }, startedAt?: string | null): Date | null {
  if (f.at) return new Date(f.at);
  if (typeof f.t === "number" && startedAt) return new Date(Date.parse(startedAt) + f.t * 1000);
  return null;
}
export function flagLabel(type: string) {
  return FLAG_LABEL[type] ?? type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
