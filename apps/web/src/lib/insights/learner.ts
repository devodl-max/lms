import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";
import type { SessionUser } from "@/lib/supabase/server";
import { menteeIds, taughtStudentIds } from "@/lib/support/tickets";
import { riskMap, type Risk } from "@/lib/risk";
import { badges, cheer, flags, levelFor, pattern, streaks, xpFor, type Facts } from "./rules";

export type LearnerInsights = Awaited<ReturnType<typeof learnerInsights>>;

/** Who may open a learner's dashboard: the learner, admins, their mentor, and teachers of their subjects. */
export async function canViewLearner(user: SessionUser, studentId: string): Promise<boolean> {
  if (user.id === studentId) return true;
  if (user.roles.some((r) => r === "admin" || r === "super_admin")) return true;
  if (user.roles.includes("mentor") && (await menteeIds(user.id)).includes(studentId)) return true;
  if (user.roles.includes("faculty") && (await taughtStudentIds(user.id)).includes(studentId)) return true;
  return false;
}

const DAY = 86_400_000;

/**
 * Everything the learner dashboards show, from one set of queries. `staff` adds contact details, tickets,
 * forum threads and doubt/mentor chats (never shown to other learners).
 */
export const learnerInsights = cache(async (studentId: string, staff = false) => {
  const db = createAdminClient();
  const now = new Date();
  const since = new Date(now.getTime() - 90 * DAY).toISOString();
  const [{ data: profile }, { data: enr }] = await Promise.all([
    db.from("profiles").select("id, full_name, email, mobile, photo_url, last_login_at").eq("id", studentId).maybeSingle(),
    db.from("enrolments").select("id, enrolment_id, status, current_semester, program_id, batch_id, programs(code, name), batches(intake_label)").eq("student_id", studentId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!profile) return null;

  const sem = enr?.current_semester ?? 1;
  const [{ data: subjects }, { data: bss }] = await Promise.all([
    enr ? db.from("subjects").select("id, code, name, semesters!inner(number), modules(chapters(content_items(id)))").eq("program_id", enr.program_id).lte("semesters.number", sem) : Promise.resolve({ data: [] }),
    enr ? db.from("batch_semesters").select("id, semesters!inner(number)").eq("batch_id", enr.batch_id) : Promise.resolve({ data: [] }),
  ]);
  const subj = (subjects ?? []) as unknown as { id: string; code: string; name: string; semesters: { number: number }; modules: { chapters: { content_items: { id: string }[] }[] }[] }[];
  const bsNow = ((bss ?? []) as unknown as { id: string; semesters: { number: number } }[]).find((b) => b.semesters.number === sem)?.id ?? null;
  const subjectIds = subj.map((s) => s.id);

  const [prog, attempts, att, sessions, threads, posts, groups, doubts, tickets, results, sr, logs, faculty, mentorRow, risk] = await Promise.all([
    db.from("content_progress").select("content_item_id, completed, updated_at").eq("student_id", studentId),
    db.from("quiz_attempts").select("score, max_score, passed, submitted_at, quizzes(subject_id, title)").eq("student_id", studentId).not("submitted_at", "is", null),
    db.from("attendance").select("session_id, present, joined_at").eq("student_id", studentId),
    bsNow ? db.from("sessions").select("id, subject_id").eq("batch_semester_id", bsNow).lt("starts_at", now.toISOString()).neq("status", "cancelled") : Promise.resolve({ data: [] }),
    db.from("forum_threads").select("id, title, subject_id, reply_count, created_at").eq("author_id", studentId).order("created_at", { ascending: false }).limit(50),
    db.from("forum_posts").select("id, created_at").eq("author_id", studentId).gte("created_at", since).limit(500),
    db.from("group_members").select("group_id, groups(name)").eq("user_id", studentId),
    db.from("chat_messages").select("room, body, created_at").eq("sender_id", studentId).like("room", "doubt:%").order("created_at", { ascending: false }).limit(200),
    db.from("support_tickets").select("id, ticket_no, subject, status, category, created_at").eq("user_id", studentId).order("created_at", { ascending: false }).limit(30),
    enr ? db.from("results").select("subject_id, total, grade, status, published, grace_marks").eq("enrolment_id", enr.id).eq("published", true) : Promise.resolve({ data: [] }),
    enr ? db.from("semester_results").select("sgpa, published_at, batch_semester_id").eq("enrolment_id", enr.id).not("published_at", "is", null).order("published_at", { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
    db.from("activity_logs").select("created_at").eq("user_id", studentId).gte("created_at", since).order("created_at", { ascending: false }).limit(1500),
    subjectIds.length ? db.from("subject_faculty").select("subject_id, batch_id, profiles!subject_faculty_faculty_id_fkey(id, full_name, email)").in("subject_id", subjectIds) : Promise.resolve({ data: [] }),
    db.from("mentor_assignments").select("mentor_id, profiles!mentor_assignments_mentor_id_fkey(id, full_name, email, mobile)").eq("student_id", studentId).eq("active", true).limit(1).maybeSingle(),
    riskMap(db, [studentId]),
  ]);

  const done = new Set((prog.data ?? []).filter((p) => p.completed).map((p) => p.content_item_id));
  const qa = (attempts.data ?? []) as unknown as { score: number | null; max_score: number | null; passed: boolean | null; submitted_at: string; quizzes: { subject_id: string; title: string } | null }[];
  const pctOf = (a: (typeof qa)[number]) => (a.max_score ? (100 * Number(a.score ?? 0)) / Number(a.max_score) : 0);
  const fac = (faculty.data ?? []) as unknown as { subject_id: string; batch_id: string | null; profiles: { id: string; full_name: string; email: string | null } | null }[];
  const facultyOf = (sid: string) => {
    const rows = fac.filter((r) => r.subject_id === sid && r.profiles);
    const mine = rows.filter((r) => r.batch_id === enr?.batch_id);
    return [...new Map((mine.length ? mine : rows).map((r) => [r.profiles!.id, { id: r.profiles!.id, name: r.profiles!.full_name, email: r.profiles!.email }])).values()];
  };
  const subjectsOut = subj.map((s) => {
    const items = s.modules.flatMap((m) => m.chapters.flatMap((c) => c.content_items));
    const q = qa.filter((a) => a.quizzes?.subject_id === s.id);
    return { id: s.id, code: s.code, name: s.name, semester: s.semesters.number, total: items.length, completed: items.filter((i) => done.has(i.id)).length, pct: items.length ? Math.round((100 * items.filter((i) => done.has(i.id)).length) / items.length) : 0, quizAvg: q.length ? Math.round(q.reduce((a, x) => a + pctOf(x), 0) / q.length) : null, quizzes: q.length, faculty: facultyOf(s.id) };
  }).sort((a, b) => b.semester - a.semester || a.code.localeCompare(b.code));

  const sessIds = new Set((sessions.data ?? []).map((s) => s.id));
  const attended = (att.data ?? []).filter((a) => a.present && sessIds.has(a.session_id)).length;
  const res = results.data ?? [];
  const failed = res.filter((r) => r.status === "fail" && !res.some((x) => x.subject_id === r.subject_id && x.status === "pass")).length;
  const m = mentorRow.data?.profiles as unknown as { id: string; full_name: string; email: string | null; mobile: string | null } | null;
  const activity = [
    ...(logs.data ?? []).map((l) => l.created_at),
    ...(prog.data ?? []).map((p) => p.updated_at).filter((d): d is string => !!d && d >= since),
    ...qa.map((a) => a.submitted_at).filter((d) => d >= since),
    ...(posts.data ?? []).map((p) => p.created_at),
    ...(threads.data ?? []).map((t) => t.created_at).filter((d) => d >= since),
    ...(doubts.data ?? []).map((d) => d.created_at).filter((d) => d >= since),
  ];
  const doubtRooms = new Map<string, { room: string; body: string; at: string; count: number }>();
  for (const d of doubts.data ?? []) { const x = doubtRooms.get(d.room); if (x) x.count++; else doubtRooms.set(d.room, { room: d.room, body: d.body, at: d.created_at, count: 1 }); }

  const facts: Facts = {
    now, activity, lastLoginAt: profile.last_login_at,
    subjects: subjectsOut.filter((s) => s.semester === sem).map((s) => ({ id: s.id, code: s.code, name: s.name, pct: s.pct, quizAvg: s.quizAvg, quizzes: s.quizzes, faculty: s.faculty })),
    quizzes: { attempts: qa.length, passed: qa.filter((a) => a.passed).length, avg: qa.length ? Math.round(qa.reduce((a, x) => a + pctOf(x), 0) / qa.length) : null },
    classes: { attended, total: sessIds.size },
    forum: { threads: (threads.data ?? []).length, posts: (posts.data ?? []).length },
    groups: (groups.data ?? []).length,
    doubts: doubtRooms.size,
    tickets: { open: (tickets.data ?? []).filter((t) => t.status !== "resolved" && t.status !== "closed").length, total: (tickets.data ?? []).length },
    results: { published: res.length, failed, sgpa: sr.data?.[0]?.sgpa ?? null },
    mentor: m ? { id: m.id, name: m.full_name } : null,
  };
  const streak = streaks(activity, now);
  const level = levelFor(xpFor(facts));
  const lastSeen = activity.reduce<string | null>((a, b) => (!a || b > a ? b : a), profile.last_login_at);
  const out = {
    student: { id: profile.id, name: profile.full_name, photo: profile.photo_url, lastSeen },
    enrolment: enr ? { id: enr.id, no: enr.enrolment_id, status: enr.status, semester: sem, program: (enr.programs as unknown as { code: string; name: string } | null)?.code ?? "", programName: (enr.programs as unknown as { name: string } | null)?.name ?? "", batch: (enr.batches as unknown as { intake_label: string } | null)?.intake_label ?? "" } : null,
    facts, streak, level, cheer: cheer(facts, streak, level),
    subjects: subjectsOut, currentSemester: sem,
    pattern: pattern(facts), badges: badges(facts, streak), flags: flags(facts),
    quizTrend: qa.sort((a, b) => a.submitted_at.localeCompare(b.submitted_at)).slice(-10).map((a) => ({ label: a.quizzes?.title ?? "Quiz", value: Math.round(pctOf(a)) })),
    risk: risk.get(studentId) ?? ({ score: 0, level: "low", reasons: [] } as Risk),
    mentor: m ? { id: m.id, name: m.full_name, email: m.email, mobile: staff ? m.mobile : null } : null,
    staff: staff ? {
      email: profile.email, mobile: profile.mobile,
      tickets: tickets.data ?? [],
      threads: (threads.data ?? []).slice(0, 10),
      doubts: [...doubtRooms.values()].slice(0, 10),
      groups: ((groups.data ?? []) as unknown as { group_id: string; groups: { name: string } | null }[]).map((g) => g.groups?.name ?? "Group"),
    } : null,
  };
  return out;
});
