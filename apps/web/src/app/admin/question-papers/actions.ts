"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, ok, type ActionResult } from "../_components/p2-lib";

const uuid = z.string().uuid();

/** Makes an existing faculty member the evaluator of a subject (and gives them the evaluator role). */
export async function addEvaluator(fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const p = z.object({ subject_id: uuid, evaluator_id: uuid }).safeParse(formObject(fd));
  if (!p.success) return fail("Choose a subject and a faculty member");
  const { data: prof } = await admin.from("profiles").select("id, full_name, roles").eq("id", p.data.evaluator_id).maybeSingle();
  if (!prof?.roles.includes("faculty")) return fail("Only a faculty member can be an evaluator");
  const { error } = await admin.from("subject_evaluators").upsert({ ...p.data, assigned_by: user.id });
  if (error) return fail(error.message);
  if (!prof.roles.includes("evaluator")) {
    const { error: e2 } = await admin.from("profiles").update({ roles: [...prof.roles, "evaluator"] }).eq("id", prof.id);
    if (e2) return fail(e2.message);
  }
  await audit("admin.evaluator.assign", "subject", p.data.subject_id, { evaluator: prof.id });
  revalidatePath("/admin/question-papers");
  return ok(`${prof.full_name} can now evaluate this subject`);
}

export async function removeEvaluator(subjectId: string, evaluatorId: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { error } = await admin.from("subject_evaluators").delete().eq("subject_id", uuid.parse(subjectId)).eq("evaluator_id", uuid.parse(evaluatorId));
  if (error) return fail(error.message);
  await audit("admin.evaluator.remove", "subject", subjectId, { evaluator: evaluatorId });
  revalidatePath("/admin/question-papers");
  return ok("Evaluator removed");
}
