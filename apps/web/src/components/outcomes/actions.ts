"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { assertSubjectAuthor, fail, okay, requireContentAuthor, type ActionResult } from "@/lib/faculty/guard";

const uuid = z.string().uuid();
const schema = z.object({
  subject_id: uuid,
  outcomes: z.array(z.object({ id: uuid.optional(), kind: z.enum(["CO", "PO"]), code: z.string().trim().regex(/^(CO|PO)\d{1,2}$/), description: z.string().trim().min(5, "Describe every outcome in a few words").max(500), bloom_level: z.string().max(20).nullable().default(null) })).max(40),
  map: z.record(z.string(), z.coerce.number().int().min(1).max(3)).default({}),
});

/** Saves a subject's COs and POs and how strongly each CO supports each PO (map key: "CO1:PO2"). */
export async function saveOutcomes(input: unknown): Promise<ActionResult> {
  const p = schema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the outcomes");
  const user = await requireContentAuthor();
  try { await assertSubjectAuthor(p.data.subject_id); } catch (e) { return fail((e as Error).message); }
  const db = createAdminClient();
  const { subject_id, outcomes, map } = p.data;
  if (new Set(outcomes.map((o) => o.code)).size !== outcomes.length) return fail("Two outcomes have the same code");
  const { data: old } = await db.from("subject_outcomes").select("id, code").eq("subject_id", subject_id);
  const gone = (old ?? []).filter((o) => !outcomes.some((x) => x.code === o.code));
  if (gone.length) {
    const { count } = await db.from("question_paper_questions").select("id", { count: "exact", head: true }).in("co_id", gone.map((g) => g.id));
    if (count) return fail(`${gone.map((g) => g.code).join(", ")} is used in a question paper and cannot be removed`);
    await db.from("subject_outcomes").delete().in("id", gone.map((g) => g.id));
  }
  if (outcomes.length) {
    const { error } = await db.from("subject_outcomes").upsert(outcomes.map((o, i) => ({ subject_id, kind: o.kind, code: o.code, description: o.description, bloom_level: o.bloom_level, order: i + 1, created_by: user.id })), { onConflict: "subject_id,code" });
    if (error) return fail(error.message);
  }
  const { data: now } = await db.from("subject_outcomes").select("id, code, kind").eq("subject_id", subject_id);
  const id = new Map((now ?? []).map((o) => [o.code, o.id]));
  const cos = (now ?? []).filter((o) => o.kind === "CO").map((o) => o.id);
  if (cos.length) await db.from("outcome_map").delete().in("co_id", cos);
  const rows = Object.entries(map).flatMap(([k, level]) => { const [c, q] = k.split(":"); const co_id = id.get(c), po_id = id.get(q); return co_id && po_id ? [{ co_id, po_id, level }] : []; });
  if (rows.length) { const { error } = await db.from("outcome_map").insert(rows); if (error) return fail(error.message); }
  await logActivity("outcomes.save", "subject", subject_id, { co: cos.length, mapped: rows.length });
  revalidatePath(`/faculty/subjects/${subject_id}/outcomes`);
  return okay();
}
