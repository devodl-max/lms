"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubject, fail, okay, requireFaculty, type ActionResult } from "@/lib/faculty/guard";
import { pickQuestions, QUESTION_TYPES } from "@/lib/faculty/questions";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as Error).message); }
};
const uuid = z.string().uuid();

const sectionSchema = z.object({
  title: z.string().min(1).max(100).default("Section"),
  type: z.enum(QUESTION_TYPES),
  count: z.coerce.number().int().min(1).max(100),
  marks_each: z.coerce.number().min(0.5).max(100),
  difficulty: z.object({ easy: z.coerce.number().int().min(0).default(0), medium: z.coerce.number().int().min(0).default(0), hard: z.coerce.number().int().min(0).default(0) }).default({ easy: 0, medium: 0, hard: 0 }),
  chapter_ids: z.array(uuid).default([]),
});
const paperSchema = z.object({ id: uuid.optional(), subject_id: uuid, title: z.string().min(3).max(200), sections: z.array(sectionSchema).min(1).max(10) });
export type PaperInput = z.infer<typeof paperSchema>;
export type PaperSection = z.infer<typeof sectionSchema>;
/** generation_rules JSON stored on papers. */
export type GenerationRules = { sections: PaperSection[]; layout: string[][]; generated_at?: string };

async function loadPaper(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("papers").select("*").eq("id", id).maybeSingle();
  if (!data) throw new Error("Paper not found");
  await assertSubject(data.subject_id);
  if (data.locked) throw new Error("Paper is locked");
  return data;
}

async function generate(subjectId: string, sections: PaperSection[], current: string[][] = [], only?: number) {
  const supabase = await createClient();
  const { data: pool } = await supabase.from("question_bank").select("id, type, difficulty, chapter_id, marks").eq("subject_id", subjectId).is("deleted_at", null).eq("exam_only", false).limit(3000);
  const all = pool ?? [];
  const layout: string[][] = sections.map((_, i) => current[i] ?? []);
  const used = new Set(layout.flatMap((l, i) => (only == null || i !== only ? l : [])));
  sections.forEach((s, i) => {
    if (only != null && i !== only) return;
    const picked = pickQuestions(all.filter((q) => q.type === s.type), { count: s.count, difficulty: s.difficulty, chapter_ids: s.chapter_ids }, used);
    picked.forEach((q) => used.add(q.id));
    layout[i] = picked.map((q) => q.id);
  });
  const total = sections.reduce((sum, s, i) => sum + layout[i].length * s.marks_each, 0);
  const shortfall = sections.map((s, i) => s.count - layout[i].length).filter((n) => n > 0).reduce((a, b) => a + b, 0);
  return { layout, total, shortfall };
}

export async function savePaper(input: unknown) {
  return wrap(async () => {
    const p = paperSchema.parse(input);
    const user = await requireFaculty(); await assertSubject(p.subject_id);
    const supabase = await createClient();
    if (p.id) {
      const cur = await loadPaper(p.id);
      const rules = (cur.generation_rules as GenerationRules | null) ?? { sections: [], layout: [] };
      const { error } = await supabase.from("papers").update({ title: p.title, generation_rules: { ...rules, sections: p.sections, layout: p.sections.map((_, i) => rules.layout?.[i] ?? []) } }).eq("id", p.id);
      if (error) return fail(error.message);
      revalidatePath(`/faculty/papers/${p.id}`); revalidatePath("/faculty/papers");
      return okay({ id: p.id });
    }
    const { layout, total } = await generate(p.subject_id, p.sections);
    const { data, error } = await supabase.from("papers").insert({ subject_id: p.subject_id, title: p.title, generation_rules: { sections: p.sections, layout, generated_at: new Date().toISOString() }, question_ids: layout.flat(), set_no: 1, total_marks: total, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("paper.create", "paper", data.id, { subject_id: p.subject_id, sections: p.sections.length });
    revalidatePath("/faculty/papers");
    return okay({ id: data.id });
  });
}

/** Regenerate all sections, or one (`section` index). */
export async function generatePaper(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid, section: z.number().int().min(0).optional() }).parse(input);
    await requireFaculty();
    const cur = await loadPaper(p.id);
    const rules = (cur.generation_rules as GenerationRules | null) ?? { sections: [], layout: [] };
    if (!rules.sections?.length) return fail("Define sections first");
    const { layout, total, shortfall } = await generate(cur.subject_id, rules.sections, rules.layout ?? [], p.section);
    const supabase = await createClient();
    const { error } = await supabase.from("papers").update({ generation_rules: { ...rules, layout, generated_at: new Date().toISOString() }, question_ids: layout.flat(), total_marks: total }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("paper.generate", "paper", p.id, { section: p.section ?? "all", total });
    revalidatePath(`/faculty/papers/${p.id}`);
    return okay({ total, shortfall });
  });
}

/** Creates another set (set_no + 1) from the same rules with a fresh random pick. */
export async function createSet(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    const user = await requireFaculty();
    const supabase = await createClient();
    const { data: cur } = await supabase.from("papers").select("*").eq("id", p.id).maybeSingle();
    if (!cur) return fail("Paper not found");
    await assertSubject(cur.subject_id);
    const rules = (cur.generation_rules as GenerationRules | null) ?? { sections: [], layout: [] };
    const { data: sets } = await supabase.from("papers").select("set_no").eq("subject_id", cur.subject_id).eq("title", cur.title).order("set_no", { ascending: false }).limit(1);
    const setNo = (sets?.[0]?.set_no ?? cur.set_no) + 1;
    const { layout, total } = await generate(cur.subject_id, rules.sections);
    const { data, error } = await supabase.from("papers").insert({ subject_id: cur.subject_id, title: cur.title, generation_rules: { sections: rules.sections, layout, generated_at: new Date().toISOString() }, question_ids: layout.flat(), set_no: setNo, total_marks: total, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("paper.set", "paper", data.id, { from: p.id, set_no: setNo });
    revalidatePath("/faculty/papers");
    return okay({ id: data.id, set_no: setNo });
  });
}

export async function lockPaper(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireFaculty();
    const cur = await loadPaper(p.id);
    if (!(cur.question_ids ?? []).length) return fail("Generate the paper before locking");
    const supabase = await createClient();
    const { error } = await supabase.from("papers").update({ locked: true }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("paper.lock", "paper", p.id, { set_no: cur.set_no, total: cur.total_marks });
    revalidatePath(`/faculty/papers/${p.id}`); revalidatePath("/faculty/papers");
    return okay();
  });
}

export async function deletePaper(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: uuid }).parse(input);
    await requireFaculty();
    await loadPaper(p.id);
    const supabase = await createClient();
    const { count } = await supabase.from("exams").select("id", { count: "exact", head: true }).or(`paper_id.eq.${p.id},paper_ids.cs.{${p.id}}`);
    if (count) return fail("Paper is attached to an exam");
    const { error } = await supabase.from("papers").delete().eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("paper.delete", "paper", p.id);
    revalidatePath("/faculty/papers");
    return okay();
  });
}
