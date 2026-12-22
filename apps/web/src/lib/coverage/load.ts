import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { countModule, type ModuleCounts } from "./rules";

export type ModuleCoverage = { id: string; title: string; order: number; counts: ModuleCounts };
export type SubjectCoverage = { id: string; code: string; name: string; program: string; semester: number | null; modules: ModuleCoverage[] };

/** Four-quadrant coverage per module for the given subjects (or every subject of a programme). */
export async function loadCoverage(opts: { subjectIds?: string[]; programId?: string }): Promise<SubjectCoverage[]> {
  const db = createAdminClient();
  let q = db.from("subjects").select("id, code, name, programs(code), semesters(number), modules(id, title, order, chapters(id, content_items(type, published_at, deleted_at)))").order("code");
  if (opts.subjectIds) q = q.in("id", opts.subjectIds.length ? opts.subjectIds : ["00000000-0000-0000-0000-000000000000"]);
  if (opts.programId) q = q.eq("program_id", opts.programId);
  const { data } = await q;
  type S = { id: string; code: string; name: string; programs: { code: string } | null; semesters: { number: number } | null; modules: { id: string; title: string; order: number; chapters: { id: string; content_items: { type: string; published_at: string | null; deleted_at: string | null }[] }[] }[] };
  const subs = (data ?? []) as unknown as S[];
  const moduleIds = subs.flatMap((s) => s.modules.map((m) => m.id));
  const chapterIds = subs.flatMap((s) => s.modules.flatMap((m) => m.chapters.map((c) => c.id)));
  const [threads, quizzes] = await Promise.all([
    moduleIds.length ? db.from("forum_threads").select("module_id").in("module_id", moduleIds) : Promise.resolve({ data: [] as { module_id: string | null }[] }),
    chapterIds.length ? db.from("quizzes").select("chapter_id, published, is_embedded_in_video").in("chapter_id", chapterIds) : Promise.resolve({ data: [] as { chapter_id: string | null; published: boolean; is_embedded_in_video: boolean }[] }),
  ]);
  const tCount = new Map<string, number>();
  for (const t of threads.data ?? []) if (t.module_id) tCount.set(t.module_id, (tCount.get(t.module_id) ?? 0) + 1);
  return subs.map((s) => ({
    id: s.id, code: s.code, name: s.name, program: s.programs?.code ?? "", semester: s.semesters?.number ?? null,
    modules: [...s.modules].sort((a, b) => a.order - b.order).map((m) => {
      const ch = new Set(m.chapters.map((c) => c.id));
      return { id: m.id, title: m.title, order: m.order, counts: countModule(m.chapters.flatMap((c) => c.content_items), tCount.get(m.id) ?? 0, (quizzes.data ?? []).filter((x) => x.chapter_id && ch.has(x.chapter_id))) };
    }),
  }));
}
