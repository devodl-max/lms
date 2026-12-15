"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { assertSubjectAuthor, requireContentAuthor, fail, okay, type ActionResult } from "@/lib/faculty/guard";
import { questionSchema, toBodyAnswer, QUESTION_TYPES, DIFFICULTIES } from "@/lib/faculty/questions";

const wrap = async <T,>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
  try { return await fn(); } catch (e) { return fail(e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : (e as Error).message); }
};

export async function saveQuestion(input: unknown) {
  return wrap(async () => {
    const q = questionSchema.parse(input);
    const user = await requireContentAuthor(); await assertSubjectAuthor(q.subject_id);
    const supabase = await createClient();
    const { body, answer } = toBodyAnswer(q);
    const row = { subject_id: q.subject_id, chapter_id: q.chapter_id ?? null, type: q.type, difficulty: q.difficulty, body, answer, marks: q.marks, tags: q.tags };
    if (q.id) {
      const { error } = await supabase.from("question_bank").update(row).eq("id", q.id);
      if (error) return fail(error.message);
      await logActivity("question.update", "question", q.id, { type: q.type });
      revalidatePath("/faculty/questions");
      return okay({ id: q.id });
    }
    const { data, error } = await supabase.from("question_bank").insert({ ...row, created_by: user.id }).select("id").single();
    if (error) return fail(error.message);
    await logActivity("question.create", "question", data.id, { type: q.type, subject_id: q.subject_id });
    revalidatePath("/faculty/questions");
    return okay({ id: data.id });
  });
}

export async function deleteQuestion(input: unknown) {
  return wrap(async () => {
    const p = z.object({ id: z.string().uuid() }).parse(input);
    await requireContentAuthor();
    const supabase = await createClient();
    const { error } = await supabase.from("question_bank").update({ deleted_at: new Date().toISOString() }).eq("id", p.id);
    if (error) return fail(error.message);
    await logActivity("question.delete", "question", p.id);
    revalidatePath("/faculty/questions");
    return okay();
  });
}

/** CSV rows (already parsed client-side with papaparse). */
const csvRow = z.object({
  type: z.enum(QUESTION_TYPES), text: z.string().min(3), difficulty: z.enum(DIFFICULTIES).default("medium"), marks: z.coerce.number().min(0).default(1),
  chapter: z.string().optional(), tags: z.string().optional(),
  option_a: z.string().optional(), option_b: z.string().optional(), option_c: z.string().optional(), option_d: z.string().optional(),
  correct: z.string().optional(), pairs: z.string().optional(), model_answer: z.string().optional(),
});
export async function bulkImportQuestions(input: unknown) {
  return wrap(async () => {
    const p = z.object({ subject_id: z.string().uuid(), rows: z.array(z.record(z.string(), z.string().optional())).min(1).max(1000) }).parse(input);
    const user = await requireContentAuthor(); await assertSubjectAuthor(p.subject_id);
    const supabase = await createClient();
    const { data: chapters } = await supabase.from("chapters").select("id, title, order, module:modules!inner(subject_id)").eq("module.subject_id", p.subject_id);
    const chapterByTitle = new Map((chapters ?? []).map((c) => [c.title.trim().toLowerCase(), c.id]));
    const errors: string[] = [];
    const inserts: Record<string, unknown>[] = [];
    p.rows.forEach((raw, i) => {
      const norm = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.trim().toLowerCase().replace(/\s+/g, "_"), (v ?? "").trim()]));
      const r = csvRow.safeParse(norm);
      if (!r.success) { errors.push(`Row ${i + 2}: ${r.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join(", ")}`); return; }
      const d = r.data;
      const opts = [["a", d.option_a], ["b", d.option_b], ["c", d.option_c], ["d", d.option_d]].filter(([, t]) => t).map(([key, text]) => ({ key: key as string, text: text as string }));
      const correctList = (d.correct ?? "").split(/[|;,]/).map((s) => s.trim()).filter(Boolean);
      const q = questionSchema.safeParse({
        subject_id: p.subject_id, chapter_id: d.chapter ? chapterByTitle.get(d.chapter.toLowerCase()) ?? null : null, type: d.type, difficulty: d.difficulty, marks: d.marks,
        tags: (d.tags ?? "").split(/[|;,]/).map((s) => s.trim()).filter(Boolean), text: d.text,
        options: d.type === "mcq" ? opts : undefined,
        correct: d.type === "mcq" ? correctList.map((c) => c.toLowerCase()) : d.type === "true_false" ? [correctList[0]?.toLowerCase() ?? ""] : d.type === "short" ? correctList : undefined,
        pairs: d.type === "match" ? (d.pairs ?? "").split("|").map((pr) => { const [left, right] = pr.split("=").map((s) => s?.trim() ?? ""); return { left, right }; }) : undefined,
        model: d.model_answer,
      });
      if (!q.success) { errors.push(`Row ${i + 2}: ${q.error.issues.map((x) => x.message).join(", ")}`); return; }
      const { body, answer } = toBodyAnswer(q.data);
      inserts.push({ subject_id: p.subject_id, chapter_id: q.data.chapter_id ?? null, type: q.data.type, difficulty: q.data.difficulty, body, answer, marks: q.data.marks, tags: q.data.tags, created_by: user.id });
    });
    let inserted = 0;
    for (let i = 0; i < inserts.length; i += 200) {
      const { error, data } = await supabase.from("question_bank").insert(inserts.slice(i, i + 200) as never).select("id");
      if (error) errors.push(error.message); else inserted += data?.length ?? 0;
    }
    await logActivity("question.import", "subject", p.subject_id, { inserted, errors: errors.length });
    revalidatePath("/faculty/questions");
    return okay({ inserted, errors });
  });
}
