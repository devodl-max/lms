import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/db/types";

/**
 * Mentor workspace data loaders. All reads use the admin client AFTER the layout has enforced
 * `requireRole("mentor")`, and every query is scoped to the mentor's own `mentor_assignments`.
 */
export const MENTOR_CAP_DEFAULT = 250;
export type Risk = { score: number; level: "low" | "medium" | "high"; reasons: string[] };

export type Learner = {
  id: string;
  full_name: string;
  email: string | null;
  mobile: string | null;
  photo_url: string | null;
  last_login_at: string | null;
  enrolment: { id: string; enrolment_id: string; status: string; current_semester: number; program_code: string; program_id: string; batch_id: string; batch_label: string } | null;
  attendance_pct: number | null;
  quiz_avg: number | null;
  risk: Risk;
};

/** Cached per request: dropout_risk for one learner. */
export const riskFor = cache(async (studentId: string): Promise<Risk> => {
  try {
    const { data } = await createAdminClient().rpc("dropout_risk", { p_student_id: studentId });
    const r = (data ?? {}) as Partial<Risk>;
    return { score: Number(r.score ?? 0), level: (r.level as Risk["level"]) ?? "low", reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [] };
  } catch {
    return { score: 0, level: "low", reasons: [] };
  }
});

export const mentorCap = cache(async (): Promise<number> => {
  try {
    const { data } = await createAdminClient().from("platform_settings").select("value").eq("key", "mentor_cap").maybeSingle();
    const v = Number(data?.value);
    return Number.isFinite(v) && v > 0 ? v : MENTOR_CAP_DEFAULT;
  } catch {
    return MENTOR_CAP_DEFAULT;
  }
});

/** All active learners of a mentor with attendance %, quiz average and risk. Cached per request. */
export const getLearners = cache(async (mentorId: string): Promise<Learner[]> => {
  const admin = createAdminClient();
  const { data: assigns } = await admin.from("mentor_assignments").select("student_id, batch_id").eq("mentor_id", mentorId).eq("active", true);
  const ids = (assigns ?? []).map((a) => a.student_id);
  if (ids.length === 0) return [];
  const [{ data: profiles }, { data: enrolments }, { data: attendance }, { data: quizzes }] = await Promise.all([
    admin.from("profiles").select("id, full_name, email, mobile, photo_url, last_login_at").in("id", ids),
    admin.from("enrolments").select("id, student_id, enrolment_id, status, current_semester, program_id, batch_id, programs(code), batches(intake_label)").in("student_id", ids).order("created_at", { ascending: false }),
    admin.from("attendance").select("student_id, present").in("student_id", ids),
    admin.from("quiz_attempts").select("student_id, score, max_score").in("student_id", ids).not("submitted_at", "is", null),
  ]);
  const att = new Map<string, { p: number; t: number }>();
  for (const a of attendance ?? []) { const c = att.get(a.student_id) ?? { p: 0, t: 0 }; c.t++; if (a.present) c.p++; att.set(a.student_id, c); }
  const qz = new Map<string, { s: number; n: number }>();
  for (const q of quizzes ?? []) { if (!q.max_score) continue; const c = qz.get(q.student_id) ?? { s: 0, n: 0 }; c.s += (Number(q.score ?? 0) / Number(q.max_score)) * 100; c.n++; qz.set(q.student_id, c); }
  const enr = new Map<string, NonNullable<Learner["enrolment"]>>();
  for (const e of enrolments ?? []) {
    if (enr.has(e.student_id)) continue;
    enr.set(e.student_id, { id: e.id, enrolment_id: e.enrolment_id, status: e.status, current_semester: e.current_semester, program_id: e.program_id, batch_id: e.batch_id, program_code: (e.programs as { code: string } | null)?.code ?? "", batch_label: (e.batches as { intake_label: string } | null)?.intake_label ?? "" });
  }
  const risks = await Promise.all(ids.map((id) => riskFor(id)));
  const riskMap = new Map(ids.map((id, i) => [id, risks[i]]));
  return (profiles ?? [])
    .map((p) => {
      const a = att.get(p.id), q = qz.get(p.id);
      return { id: p.id, full_name: p.full_name, email: p.email, mobile: p.mobile, photo_url: p.photo_url, last_login_at: p.last_login_at, enrolment: enr.get(p.id) ?? null, attendance_pct: a && a.t ? Math.round((100 * a.p) / a.t) : null, quiz_avg: q && q.n ? Math.round(q.s / q.n) : null, risk: riskMap.get(p.id) ?? { score: 0, level: "low", reasons: [] } };
    })
    .sort((x, y) => y.risk.score - x.risk.score || x.full_name.localeCompare(y.full_name));
});

export async function getLearner(mentorId: string, studentId: string): Promise<Learner | null> {
  return (await getLearners(mentorId)).find((l) => l.id === studentId) ?? null;
}

export type SubjectProgress = { id: string; code: string; name: string; semester: number; total: number; completed: number; pct: number };

/** Per-subject content completion for a learner (subjects up to the current semester). */
export async function subjectProgress(studentId: string, programId: string, currentSemester: number): Promise<SubjectProgress[]> {
  const admin = createAdminClient();
  const { data: subjects } = await admin.from("subjects").select("id, code, name, semesters(number), modules(id, chapters(id, content_items(id)))").eq("program_id", programId);
  const { data: done } = await admin.from("content_progress").select("content_item_id").eq("student_id", studentId).eq("completed", true);
  const doneSet = new Set((done ?? []).map((d) => d.content_item_id));
  const out: SubjectProgress[] = [];
  for (const s of subjects ?? []) {
    const sem = (s.semesters as { number: number } | null)?.number ?? 1;
    if (sem > currentSemester) continue;
    const items = (s.modules as { chapters: { content_items: { id: string }[] }[] }[]).flatMap((m) => m.chapters.flatMap((c) => c.content_items));
    const completed = items.filter((i) => doneSet.has(i.id)).length;
    out.push({ id: s.id, code: s.code, name: s.name, semester: sem, total: items.length, completed, pct: items.length ? Math.round((100 * completed) / items.length) : 0 });
  }
  return out.sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
}

export async function recentActivity(studentId: string, limit = 12): Promise<Pick<Tables<"activity_logs">, "action" | "entity_type" | "created_at">[]> {
  const { data } = await createAdminClient().from("activity_logs").select("action, entity_type, created_at").eq("user_id", studentId).order("created_at", { ascending: false }).limit(limit);
  return data ?? [];
}

export async function interactionsFor(mentorId: string, studentId?: string, limit = 50) {
  let q = createAdminClient().from("mentor_interactions").select("id, student_id, channel, note, escalated, occurred_at").eq("mentor_id", mentorId).order("occurred_at", { ascending: false }).limit(limit);
  if (studentId) q = q.eq("student_id", studentId);
  const { data } = await q;
  return data ?? [];
}

export async function interactionsThisMonth(mentorId: string) {
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const { count } = await createAdminClient().from("mentor_interactions").select("id", { count: "exact", head: true }).eq("mentor_id", mentorId).gte("occurred_at", start.toISOString());
  return count ?? 0;
}

export type MentorSession = { id: string; title: string; starts_at: string; ends_at: string; join_url: string; meeting_id: string; learners: number; created_at: string };

/** Mentor sessions are recorded as the mentor's own `mentor_session` notifications (payload holds the Teams link); see ASSUMPTIONS. */
export async function mentorSessions(mentorId: string, upcomingOnly = false): Promise<MentorSession[]> {
  const { data } = await createAdminClient().from("notifications").select("id, title, payload, created_at").eq("user_id", mentorId).eq("type", "mentor_session").order("created_at", { ascending: false }).limit(50);
  const now = Date.now();
  return (data ?? [])
    .map((n) => { const p = (n.payload ?? {}) as Record<string, string | number>; return { id: n.id, title: String(p.title ?? n.title), starts_at: String(p.starts_at ?? ""), ends_at: String(p.ends_at ?? ""), join_url: String(p.join_url ?? ""), meeting_id: String(p.meeting_id ?? ""), learners: Number(p.learners ?? 0), created_at: n.created_at }; })
    .filter((s) => !upcomingOnly || new Date(s.ends_at).getTime() >= now)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}

export const chatRoom = (mentorId: string) => `mentor:${mentorId}`;
