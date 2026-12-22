/** Four-quadrant model (task 44): every module needs e-material, video, a discussion and a self-assessment. */
export const QUADRANTS = [
  { key: "elm", label: "e-Learning material" },
  { key: "video", label: "Video" },
  { key: "discussion", label: "Discussion forum" },
  { key: "assessment", label: "Self-assessment" },
] as const;
export type QuadrantKey = (typeof QUADRANTS)[number]["key"];
export type ModuleCounts = Record<QuadrantKey, number>;

export type ContentRow = { type: string; published_at: string | null; deleted_at?: string | null };
export type QuizRow = { published: boolean | null; is_embedded_in_video?: boolean | null };

/** Counts a module's live items per quadrant. Drafts, deleted items and unpublished quizzes do not count. */
export function countModule(items: ContentRow[], threads: number, quizzes: QuizRow[]): ModuleCounts {
  const live = items.filter((i) => !i.deleted_at && i.published_at);
  return {
    elm: live.filter((i) => i.type === "pdf" || i.type === "reading" || i.type === "ebook" || i.type === "link").length,
    video: live.filter((i) => i.type === "video").length,
    discussion: Math.max(0, threads),
    assessment: quizzes.filter((q) => q.published).length,
  };
}

export function missing(c: ModuleCounts): QuadrantKey[] {
  return QUADRANTS.filter((q) => !(c[q.key] > 0)).map((q) => q.key);
}

/** 0–4 quadrants present. */
export const score = (c: ModuleCounts) => 4 - missing(c).length;

/** Share of modules with all four quadrants, rounded to a whole percent. */
export function completeShare(mods: ModuleCounts[]): number {
  if (!mods.length) return 0;
  return Math.round((100 * mods.filter((m) => missing(m).length === 0).length) / mods.length);
}
