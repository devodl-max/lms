import "server-only";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import type { PaperBuilderData } from "./paper-builder";
import type { GenerationRules } from "./actions";
import type { QuestionBody } from "@/lib/faculty/questions";

export async function loadPaperBuilder(paperId?: string): Promise<PaperBuilderData> {
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const [{ data: chapters }, pRes] = await Promise.all([
    ids.length ? supabase.from("chapters").select("id, title, order, module:modules!inner(subject_id, title, order)").in("module.subject_id", ids) : Promise.resolve({ data: [] as never[] }),
    paperId ? supabase.from("papers").select("*").eq("id", paperId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const chapterList = (chapters ?? []).sort((a, b) => (a.module?.order ?? 0) - (b.module?.order ?? 0) || a.order - b.order).map((c) => ({ id: c.id, title: c.title, subject_id: c.module?.subject_id ?? "", module: c.module?.title ?? "" }));
  const chTitle = new Map(chapterList.map((c) => [c.id, c.title]));
  const p = pRes.data;
  let paper: PaperBuilderData["paper"] = null;
  const questions: PaperBuilderData["questions"] = {};
  let sets: PaperBuilderData["sets"] = [];
  if (p && ids.includes(p.subject_id)) {
    const rules = (p.generation_rules as GenerationRules | null) ?? { sections: [], layout: [] };
    paper = { id: p.id, subject_id: p.subject_id, title: p.title, set_no: p.set_no, locked: p.locked, total_marks: Number(p.total_marks ?? 0), sections: rules.sections ?? [], layout: rules.layout ?? [], generated_at: rules.generated_at };
    const qids = (p.question_ids ?? []).slice(0, 500);
    const [{ data: qs }, { data: setRows }] = await Promise.all([
      qids.length ? supabase.from("question_bank").select("id, type, difficulty, marks, body, chapter_id").in("id", qids) : Promise.resolve({ data: [] as never[] }),
      supabase.from("papers").select("id, set_no, locked").eq("subject_id", p.subject_id).eq("title", p.title).order("set_no"),
    ]);
    (qs ?? []).forEach((q) => { const b = q.body as QuestionBody; questions[q.id] = { id: q.id, type: q.type, difficulty: q.difficulty, marks: Number(q.marks), text: b.text, options: b.options ?? [], chapter: (q.chapter_id && chTitle.get(q.chapter_id)) || "" }; });
    sets = setRows ?? [];
  }
  return { subjects: subjects.map((s) => ({ id: s.id, code: s.code, name: s.name })), chapters: chapterList, paper, questions, sets };
}
