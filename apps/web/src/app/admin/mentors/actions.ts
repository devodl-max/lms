"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, mentorCap, notifyUsers, ok, type ActionResult } from "../_components/p2-lib";

const uuid = z.string().uuid();

/** Move the selected students to another mentor (bulk). */
export async function reassignLearners(targetMentorId: string, studentIds: string[]): Promise<ActionResult> {
  const { admin } = await adminCtx();
  if (!uuid.safeParse(targetMentorId).success) return fail("Pick a target mentor");
  const ids = studentIds.filter((s) => uuid.safeParse(s).success);
  if (!ids.length) return fail("No students selected");
  const { data: target } = await admin.from("profiles").select("id, full_name, email, mobile, roles, is_active").eq("id", targetMentorId).maybeSingle();
  if (!target || !target.roles.includes("mentor") || !target.is_active) return fail("Target is not an active mentor");
  const cap = await mentorCap(admin);
  const { data: load } = await admin.rpc("mentor_load", { p_mentor_id: targetMentorId });
  if ((load ?? 0) + ids.length > cap) return fail(`Target mentor would exceed the cap of ${cap} (current ${load ?? 0} + ${ids.length})`);
  const { data: current } = await admin.from("mentor_assignments").select("id, student_id, batch_id").in("student_id", ids).eq("active", true);
  await admin.from("mentor_assignments").update({ active: false }).in("student_id", ids).eq("active", true).neq("mentor_id", targetMentorId);
  const rows = ids.map((student_id) => ({ mentor_id: targetMentorId, student_id, batch_id: (current ?? []).find((c) => c.student_id === student_id)?.batch_id ?? null, active: true }));
  const { error } = await admin.from("mentor_assignments").upsert(rows, { onConflict: "mentor_id,student_id" });
  if (error) return fail(error.message);
  await notifyUsers(admin, ids, "mentor_assigned", { mentor: target.full_name, contact: target.email ?? target.mobile ?? "" }, { link: "/student/mentor" });
  await audit("admin.mentor.reassign", "profile", targetMentorId, { students: ids.length });
  revalidatePath("/admin/mentors");
  return ok(`Moved ${ids.length} learner(s) to ${target.full_name}`);
}

/** Calls assign_mentor for every active student without an active mentor. */
export async function autoAssignUnassigned(): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: enrols } = await admin.from("enrolments").select("student_id, batch_id").in("status", ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"]).limit(10000);
  const { data: assigned } = await admin.from("mentor_assignments").select("student_id").eq("active", true).limit(20000);
  const have = new Set((assigned ?? []).map((a) => a.student_id));
  const todo = (enrols ?? []).filter((e) => !have.has(e.student_id));
  if (!todo.length) return ok("Every active student already has a mentor");
  let done = 0, full = 0; const mentors = new Map<string, number>();
  for (const e of todo) {
    const { data: m } = await admin.rpc("assign_mentor", { p_student_id: e.student_id, p_batch_id: e.batch_id });
    if (m) { done++; mentors.set(m, (mentors.get(m) ?? 0) + 1); } else full++;
  }
  for (const [mentorId] of mentors) {
    const { data: mp } = await admin.from("profiles").select("full_name, email, mobile").eq("id", mentorId).single();
    const students = todo.map((t) => t.student_id);
    const { data: mine } = await admin.from("mentor_assignments").select("student_id").eq("mentor_id", mentorId).eq("active", true).in("student_id", students);
    await notifyUsers(admin, (mine ?? []).map((x) => x.student_id), "mentor_assigned", { mentor: mp?.full_name ?? "", contact: mp?.email ?? mp?.mobile ?? "" }, { link: "/student/mentor" });
  }
  await audit("admin.mentor.auto_assign", "mentor_assignments", undefined, { assigned: done, unassignable: full });
  revalidatePath("/admin/mentors");
  return full ? ok(`Assigned ${done}; ${full} could not be assigned because all mentors are at the cap`, { assigned: done, unassignable: full }) : ok(`Assigned ${done} student(s)`);
}

const groupSchema = z.object({ name: z.string().min(2).max(80) });
export async function createMentorGroup(mentorId: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = groupSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail("Group name required");
  const { data: mentees } = await admin.from("mentor_assignments").select("student_id").eq("mentor_id", mentorId).eq("active", true);
  const { data: g, error } = await admin.from("groups").insert({ name: parsed.data.name, type: "mentor", created_by: user.id }).select("id").single();
  if (error) return fail(error.message);
  const members = [{ group_id: g.id, user_id: mentorId, role: "mentor" }, ...(mentees ?? []).map((m) => ({ group_id: g.id, user_id: m.student_id, role: "member" }))];
  await admin.from("group_members").upsert(members, { onConflict: "group_id,user_id" });
  await audit("admin.mentor.group.create", "group", g.id, { mentor: mentorId, members: members.length });
  revalidatePath(`/admin/mentors/${mentorId}`);
  return ok(`Group "${parsed.data.name}" created with ${members.length} members`);
}

export async function unassignLearner(mentorId: string, studentId: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { error } = await admin.from("mentor_assignments").update({ active: false }).eq("mentor_id", mentorId).eq("student_id", studentId);
  if (error) return fail(error.message);
  await audit("admin.mentor.unassign", "profile", studentId, { mentor: mentorId });
  revalidatePath(`/admin/mentors/${mentorId}`);
  return ok("Learner unassigned");
}
