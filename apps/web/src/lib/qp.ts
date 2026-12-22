import "server-only";
import { createAdminClient, type SessionUser } from "@/lib/supabase/server";
import { notifyUsers } from "@/lib/notify";
import type { Json, Tables } from "@/lib/db/types";
import { paperIssues, paperMarks, sectionMarks, type QpPaper, type QpStatus } from "@/lib/qp-rules";

/**
 * Question papers: teacher sets → evaluator approves or returns with remarks → super admin approves → sealed.
 * The tables have no row-level policy, so nobody (student or staff) can read them through the API; every read
 * and write goes through this file after a role check. On approval the paper becomes an exam paper whose
 * questions are flagged exam_only, which keeps them out of quizzes and out of the question bank.
 */
export type QpRow = Tables<"question_papers">;
export type QpFull = { row: QpRow; paper: QpPaper & { sections: (QpPaper["sections"][number] & { id: string })[] }; subject: { id: string; code: string; name: string; program: string; semester: number | null }; outcomes: { id: string; code: string; description: string }[]; events: { action: string; remarks: string | null; version: number | null; created_at: string; by: string }[]; total: number; author: string; evaluator: string | null };
export type QpResult = { ok: true; id?: string } | { ok: false; error: string };
const no = (error: string): QpResult => ({ ok: false, error });
const now = () => new Date().toISOString();

export async function loadPaper(id: string): Promise<QpFull | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const db = createAdminClient();
  const { data: row } = await db.from("question_papers").select("*").eq("id", id).maybeSingle();
  if (!row) return null;
  const [{ data: secs }, { data: qs }, { data: ev }, { data: subj }, { data: outs }] = await Promise.all([
    db.from("question_paper_sections").select("*").eq("paper_id", id).order("order"),
    db.from("question_paper_questions").select("*").eq("paper_id", id).order("order"),
    db.from("question_paper_events").select("*").eq("paper_id", id).order("created_at", { ascending: false }),
    db.from("subjects").select("id, code, name, programs(code, name), semesters(number)").eq("id", row.subject_id).single(),
    db.from("subject_outcomes").select("id, code, description").eq("subject_id", row.subject_id).eq("kind", "CO").order("order"),
  ]);
  const people = [...new Set([row.created_by, row.evaluator_id, ...(ev ?? []).map((e) => e.actor_id)].filter((x): x is string => !!x))];
  const { data: profs } = await db.from("profiles").select("id, full_name").in("id", people);
  const nm = new Map((profs ?? []).map((p) => [p.id, p.full_name]));
  const s = subj as unknown as { id: string; code: string; name: string; programs: { code: string; name: string } | null; semesters: { number: number } | null };
  const paper = {
    id: row.id, subject_id: row.subject_id, title: row.title, duration_minutes: row.duration_minutes, instructions: row.instructions ?? "",
    sections: (secs ?? []).map((x) => ({ id: x.id, title: x.title, instructions: x.instructions ?? "", attempt_count: x.attempt_count, questions: (qs ?? []).filter((q) => q.section_id === x.id).map((q) => ({ id: q.id, type: q.type as "objective" | "subjective", text: q.text, options: (q.options as unknown as { id: string; text: string }[]) ?? [], correct: q.correct ?? [], model_answer: q.model_answer ?? "", marks: Number(q.marks), co_id: q.co_id })) })),
  };
  return {
    row, paper, subject: { id: s.id, code: s.code, name: s.name, program: s.programs?.name ?? "", semester: s.semesters?.number ?? null }, outcomes: outs ?? [],
    events: (ev ?? []).map((e) => ({ action: e.action, remarks: e.remarks, version: e.version, created_at: e.created_at, by: nm.get(e.actor_id ?? "") ?? "System" })),
    total: paperMarks(paper), author: nm.get(row.created_by) ?? "Teacher", evaluator: row.evaluator_id ? nm.get(row.evaluator_id) ?? null : null,
  };
}

const teaches = async (userId: string, subjectId: string) => !!(await createAdminClient().from("subject_faculty").select("id").eq("faculty_id", userId).eq("subject_id", subjectId).limit(1)).data?.length;
export const evaluates = async (userId: string, subjectId: string) => !!(await createAdminClient().from("subject_evaluators").select("subject_id").eq("evaluator_id", userId).eq("subject_id", subjectId).limit(1)).data?.length;
const isSuper = (u: Pick<SessionUser, "roles">) => u.roles.includes("super_admin");

/** Who may open a paper: teachers of the subject, its evaluators once it is submitted, the super admin; admins see the list only. */
export async function paperAccess(user: SessionUser, row: QpRow): Promise<{ view: boolean; edit: boolean; evaluate: boolean; approve: boolean }> {
  const st = row.status as QpStatus;
  const teacher = user.roles.includes("faculty") && (await teaches(user.id, row.subject_id));
  const evaluator = user.roles.includes("evaluator") && row.created_by !== user.id && (await evaluates(user.id, row.subject_id));
  return {
    view: isSuper(user) || teacher || (evaluator && st !== "draft"),
    edit: teacher && (st === "draft" || st === "changes_requested"),
    evaluate: evaluator && st === "in_evaluation",
    approve: isSuper(user) && st === "evaluated" && row.created_by !== user.id && row.evaluated_by !== user.id,
  };
}

async function log(paperId: string, actor: string, action: string, version: number, remarks?: string | null) {
  await createAdminClient().from("question_paper_events").insert({ paper_id: paperId, actor_id: actor, action, version, remarks: remarks ?? null });
}
const superIds = async () => ((await createAdminClient().from("profiles").select("id").contains("roles", ["super_admin"]).eq("is_active", true)).data ?? []).map((p) => p.id);

export async function savePaper(user: SessionUser, p: QpPaper): Promise<QpResult> {
  const db = createAdminClient();
  if (!user.roles.includes("faculty") || !(await teaches(user.id, p.subject_id))) return no("You are not assigned to this subject");
  const cos = new Set(((await db.from("subject_outcomes").select("id").eq("subject_id", p.subject_id).eq("kind", "CO")).data ?? []).map((c) => c.id));
  if (p.sections.some((s) => s.questions.some((q) => q.co_id && !cos.has(q.co_id)))) return no("A question uses a course outcome of another subject");
  let id = p.id, version = 1;
  if (id) {
    const { data: row } = await db.from("question_papers").select("*").eq("id", id).maybeSingle();
    if (!row || row.subject_id !== p.subject_id) return no("Paper not found");
    if (!(await paperAccess(user, row)).edit) return no("This paper can no longer be edited");
    version = row.version;
    const { error } = await db.from("question_papers").update({ title: p.title, duration_minutes: p.duration_minutes, instructions: p.instructions || null, updated_at: now() }).eq("id", id);
    if (error) return no(error.message);
  } else {
    const { data, error } = await db.from("question_papers").insert({ subject_id: p.subject_id, title: p.title, duration_minutes: p.duration_minutes, instructions: p.instructions || null, created_by: user.id }).select("id").single();
    if (error || !data) return no(error?.message ?? "Could not create the paper");
    id = data.id;
    await log(id, user.id, "created", 1);
  }
  // Write the new content first and remove the old afterwards, so a failure half-way never loses the paper.
  const { data: old } = await db.from("question_paper_sections").select("id").eq("paper_id", id);
  const { data: secs, error: e1 } = await db.from("question_paper_sections").insert(p.sections.map((s, i) => ({ paper_id: id!, order: i + 1, title: s.title.trim() || `Section ${String.fromCharCode(65 + i)}`, instructions: s.instructions || null, attempt_count: s.attempt_count }))).select("id, order");
  if (e1) return no(e1.message);
  const secId = new Map((secs ?? []).map((s) => [s.order, s.id]));
  const rows = p.sections.flatMap((s, i) => s.questions.map((q, j) => ({ paper_id: id!, section_id: secId.get(i + 1)!, order: j + 1, type: q.type, text: q.text, options: (q.type === "objective" ? q.options : []) as unknown as Json, correct: q.type === "objective" ? q.correct : [], model_answer: q.model_answer || null, marks: q.marks, co_id: q.co_id })));
  if (rows.length) {
    const { error: e2 } = await db.from("question_paper_questions").insert(rows);
    if (e2) { await db.from("question_paper_sections").delete().in("id", [...secId.values()]); return no(e2.message); }
  }
  if (old?.length) await db.from("question_paper_sections").delete().in("id", old.map((o) => o.id));
  void version;
  return { ok: true, id };
}

export async function submitPaper(user: SessionUser, id: string): Promise<QpResult> {
  const db = createAdminClient();
  const full = await loadPaper(id);
  if (!full || !(await paperAccess(user, full.row)).edit) return no("This paper cannot be sent now");
  const issues = paperIssues(full.paper);
  if (issues.length) return no(issues[0]);
  const { data: evs } = await db.from("subject_evaluators").select("evaluator_id").eq("subject_id", full.row.subject_id).neq("evaluator_id", full.row.created_by);
  if (!evs?.length) return no("No evaluator is assigned to this subject yet. Ask the admin to add one under Question Papers.");
  const version = full.row.status === "changes_requested" ? full.row.version + 1 : full.row.version;
  const { data: upd } = await db.from("question_papers").update({ status: "in_evaluation", version, submitted_at: now(), evaluated_at: null, evaluated_by: null, updated_at: now() }).eq("id", id).in("status", ["draft", "changes_requested"]).select("id").maybeSingle();
  if (!upd) return no("This paper was already sent");
  await log(id, user.id, "submitted", version);
  await notifyUsers(evs.map((e) => e.evaluator_id), { templateKey: "paper_submitted", vars: { subject: `${full.subject.code} ${full.subject.name}`, title: full.row.title, by: user.full_name }, link: `/evaluator/papers/${id}` });
  return { ok: true, id };
}

export async function evaluatePaper(user: SessionUser, id: string, approve: boolean, remarks: string): Promise<QpResult> {
  const db = createAdminClient();
  const full = await loadPaper(id);
  if (!full || !(await paperAccess(user, full.row)).evaluate) return no("This paper is not waiting for your evaluation");
  if (!approve && remarks.trim().length < 5) return no("Write what needs to change");
  const { data: upd } = await db.from("question_papers").update({ status: approve ? "evaluated" : "changes_requested", evaluator_id: user.id, evaluated_by: approve ? user.id : null, evaluated_at: approve ? now() : null, updated_at: now() }).eq("id", id).eq("status", "in_evaluation").select("id").maybeSingle();
  if (!upd) return no("Someone else just handled this paper");
  await log(id, user.id, approve ? "evaluated" : "returned", full.row.version, remarks);
  if (approve) await notifyUsers(await superIds(), { templateKey: "paper_evaluated", vars: { subject: `${full.subject.code} ${full.subject.name}`, title: full.row.title, by: user.full_name }, link: `/admin/question-papers/${id}` });
  else await notifyUsers([full.row.created_by], { templateKey: "paper_changes", vars: { title: full.row.title, by: user.full_name, message: remarks }, link: `/faculty/question-papers/${id}` });
  return { ok: true, id };
}

/** Super admin: approve and seal (creates the exam paper), or send back to the teacher. */
export async function decidePaper(user: SessionUser, id: string, approve: boolean, remarks: string): Promise<QpResult> {
  const db = createAdminClient();
  const full = await loadPaper(id);
  if (!full) return no("Paper not found");
  if (!(await paperAccess(user, full.row)).approve) return no(isSuper(user) ? "This paper is not ready for approval" : "Only the super admin can approve question papers");
  if (!approve) {
    if (remarks.trim().length < 5) return no("Write what needs to change");
    const { data: upd } = await db.from("question_papers").update({ status: "changes_requested", evaluated_by: null, evaluated_at: null, updated_at: now() }).eq("id", id).eq("status", "evaluated").select("id").maybeSingle();
    if (!upd) return no("This paper was already decided");
    await log(id, user.id, "returned", full.row.version, remarks);
    await notifyUsers([full.row.created_by], { templateKey: "paper_changes", vars: { title: full.row.title, by: user.full_name, message: remarks }, link: `/faculty/question-papers/${id}` });
    return { ok: true, id };
  }
  const { data: claim } = await db.from("question_papers").update({ status: "approved", approved_by: user.id, approved_at: now(), updated_at: now() }).eq("id", id).eq("status", "evaluated").select("id").maybeSingle();
  if (!claim) return no("This paper was already decided");
  try {
    const layout: string[][] = [];
    for (const s of full.paper.sections) {
      const { data: qb, error } = await db.from("question_bank").insert(s.questions.map((q) => ({
        subject_id: full.row.subject_id, type: q.type === "objective" ? ("mcq" as const) : ("long" as const), difficulty: "medium", marks: q.marks, exam_only: true, created_by: full.row.created_by,
        tags: ["exam", full.outcomes.find((o) => o.id === q.co_id)?.code ?? ""].filter(Boolean),
        body: { text: q.text, ...(q.type === "objective" ? { options: q.options.map((o) => ({ id: o.id, text: o.text })) } : {}) } as Json, answer: (q.type === "objective" ? { correct: q.correct } : { model: q.model_answer }) as Json,
      }))).select("id");
      if (error || !qb) throw new Error(error?.message ?? "Could not store the questions");
      layout.push(qb.map((r) => r.id));
    }
    const sections = full.paper.sections.map((s) => ({ title: s.title, instructions: s.instructions, attempt_count: s.attempt_count, marks: sectionMarks(s), type: "mixed", count: s.questions.length }));
    const { data: ep, error } = await db.from("papers").insert({ subject_id: full.row.subject_id, title: full.row.title, set_no: 1, question_ids: layout.flat(), total_marks: full.total, locked: true, approved: true, created_by: full.row.created_by, generation_rules: { sections, layout, source: "question_paper", source_id: id } as unknown as Json }).select("id").single();
    if (error || !ep) throw new Error(error?.message ?? "Could not create the exam paper");
    await db.from("question_papers").update({ exam_paper_id: ep.id }).eq("id", id);
  } catch (e) {
    await db.from("question_papers").update({ status: "evaluated", approved_by: null, approved_at: null }).eq("id", id);
    return no((e as Error).message);
  }
  await log(id, user.id, "approved", full.row.version, remarks || null);
  await notifyUsers([full.row.created_by, ...(full.row.evaluated_by ? [full.row.evaluated_by] : [])], { templateKey: "paper_approved", vars: { title: full.row.title }, link: "/me/notifications" });
  return { ok: true, id };
}
