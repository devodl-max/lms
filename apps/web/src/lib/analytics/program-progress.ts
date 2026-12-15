import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { riskMap } from "@/lib/risk";

type Db = ReturnType<typeof createAdminClient>;

export type LearnerProgress = {
  enrolmentUuid: string;
  enrolmentId: string;
  name: string;
  email: string | null;
  batch: string;
  semester: number;
  status: string;
  /** % of published content completed in the current semester's subjects. */
  semesterCompletion: number;
  /** % of all published programme content completed. */
  overallCompletion: number;
  doneItems: number;
  totalItems: number;
  quizAvg: number | null;
  attendance: number | null;
  cgpa: number | null;
  risk: "low" | "medium" | "high";
  lastLogin: string | null;
};

export type ProgramProgress = {
  program: { id: string; code: string; name: string; duration_semesters: number };
  batches: { id: string; label: string }[];
  learners: LearnerProgress[];
  summary: { learners: number; active: number; avgSemesterCompletion: number; avgQuiz: number | null; avgAttendance: number | null; atRisk: number; avgCgpa: number | null };
  distribution: { label: string; value: number }[];
  bySemester: { label: string; value: number }[];
  subjectsBySemester: { semester: number; subjects: { id: string; code: string; name: string; items: number }[] }[];
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, v) => s + v, 0) / xs.length) * 10) / 10 : null);
const ACTIVEISH = new Set(["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG", "DEGREE_ELIGIBLE"]);

async function chunked<T>(ids: string[], size: number, fn: (part: string[]) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) {
    const { data } = await fn(ids.slice(i, i + size));
    out.push(...(data ?? []));
  }
  return out;
}

/**
 * Learning progress of every learner of one programme: content completion (current semester and whole programme),
 * quiz average, attendance, CGPA and dropout risk. A handful of grouped queries; aggregation in TypeScript.
 */
export async function loadProgramProgress(db: Db, programCode: string, filters: { batchId?: string; semester?: number } = {}): Promise<ProgramProgress | null> {
  const { data: program } = await db.from("programs").select("id, code, name, duration_semesters").eq("code", programCode).maybeSingle();
  if (!program) return null;

  const [{ data: batches }, { data: semesters }, { data: subjects }] = await Promise.all([
    db.from("batches").select("id, intake_label").eq("program_id", program.id).order("start_date", { ascending: false }),
    db.from("semesters").select("id, number").eq("program_id", program.id),
    db.from("subjects").select("id, code, name, semester_id").eq("program_id", program.id).order("code"),
  ]);
  const semNo = new Map((semesters ?? []).map((s) => [s.id, s.number]));
  const subjectIds = (subjects ?? []).map((s) => s.id);
  const subjSem = new Map((subjects ?? []).map((s) => [s.id, semNo.get(s.semester_id) ?? 0]));

  // Published content per subject.
  const modules = subjectIds.length ? (await db.from("modules").select("id, subject_id").in("subject_id", subjectIds)).data ?? [] : [];
  const modSubject = new Map(modules.map((m) => [m.id, m.subject_id]));
  const chapters = await chunked<{ id: string; module_id: string }>(modules.map((m) => m.id), 300, (part) => db.from("chapters").select("id, module_id").in("module_id", part));
  const chSubject = new Map(chapters.map((c) => [c.id, modSubject.get(c.module_id) ?? ""]));
  const items = await chunked<{ id: string; chapter_id: string }>(chapters.map((c) => c.id), 300, (part) => db.from("content_items").select("id, chapter_id").in("chapter_id", part).not("published_at", "is", null).is("deleted_at", null));
  const itemSubject = new Map(items.map((i) => [i.id, chSubject.get(i.chapter_id) ?? ""]));
  const itemsPerSemester = new Map<number, number>();
  const itemsPerSubject = new Map<string, number>();
  items.forEach((i) => {
    const sid = itemSubject.get(i.id) ?? "";
    const s = subjSem.get(sid) ?? 0;
    itemsPerSemester.set(s, (itemsPerSemester.get(s) ?? 0) + 1);
    itemsPerSubject.set(sid, (itemsPerSubject.get(sid) ?? 0) + 1);
  });

  // Learners.
  let eq = db.from("enrolments").select("id, enrolment_id, student_id, batch_id, current_semester, status, cgpa, profile:profiles!enrolments_student_id_fkey(full_name, email, last_login_at)").eq("program_id", program.id).not("status", "in", "(WITHDRAWN)").limit(3000);
  if (filters.batchId) eq = eq.eq("batch_id", filters.batchId);
  if (filters.semester) eq = eq.eq("current_semester", filters.semester);
  const { data: enrolments } = await eq;
  const enr = enrolments ?? [];
  const studentIds = [...new Set(enr.map((e) => e.student_id))];

  // Completion.
  const itemIds = items.map((i) => i.id);
  const progress = studentIds.length && itemIds.length
    ? await chunked<{ student_id: string; content_item_id: string }>(studentIds, 100, (part) => db.from("content_progress").select("student_id, content_item_id").eq("completed", true).in("student_id", part).limit(20000))
    : [];
  const itemSet = new Set(itemIds);
  const done = new Map<string, string[]>();
  progress.forEach((p) => { if (itemSet.has(p.content_item_id)) done.set(p.student_id, [...(done.get(p.student_id) ?? []), p.content_item_id]); });

  // Quizzes of this programme.
  const quizzes = subjectIds.length ? (await db.from("quizzes").select("id").in("subject_id", subjectIds)).data ?? [] : [];
  const attempts = quizzes.length && studentIds.length
    ? await chunked<{ student_id: string; score: number | null; max_score: number | null }>(studentIds, 100, (part) => db.from("quiz_attempts").select("student_id, score, max_score").in("quiz_id", quizzes.map((q) => q.id)).in("student_id", part).not("submitted_at", "is", null).limit(20000))
    : [];
  const quizPct = new Map<string, number[]>();
  attempts.forEach((a) => { if (a.max_score) quizPct.set(a.student_id, [...(quizPct.get(a.student_id) ?? []), (Number(a.score ?? 0) / Number(a.max_score)) * 100]); });

  // Attendance: held (past, not cancelled) sessions of the learner's batch vs present rows.
  const { data: bsRows } = enr.length ? await db.from("batch_semesters").select("id, batch_id").in("batch_id", [...new Set(enr.map((e) => e.batch_id))]) : { data: [] as { id: string; batch_id: string }[] };
  const bsBatch = new Map((bsRows ?? []).map((b) => [b.id, b.batch_id]));
  const sessions = subjectIds.length && bsRows?.length
    ? (await db.from("sessions").select("id, batch_semester_id").in("subject_id", subjectIds).in("batch_semester_id", bsRows.map((b) => b.id)).lt("ends_at", new Date().toISOString()).neq("status", "cancelled").limit(5000)).data ?? []
    : [];
  const heldByBatch = new Map<string, number>();
  sessions.forEach((s) => { const b = bsBatch.get(s.batch_semester_id) ?? ""; heldByBatch.set(b, (heldByBatch.get(b) ?? 0) + 1); });
  const present = sessions.length && studentIds.length
    ? await chunked<{ student_id: string }>(studentIds, 100, (part) => db.from("attendance").select("student_id").eq("present", true).in("session_id", sessions.map((s) => s.id)).in("student_id", part).limit(20000))
    : [];
  const presentBy = new Map<string, number>();
  present.forEach((p) => presentBy.set(p.student_id, (presentBy.get(p.student_id) ?? 0) + 1));

  const risks = await riskMap(db, studentIds.slice(0, 1500));
  const batchLabel = new Map((batches ?? []).map((b) => [b.id, b.intake_label]));

  const learners: LearnerProgress[] = enr.map((e) => {
    const mine = done.get(e.student_id) ?? [];
    const doneCur = mine.filter((id) => subjSem.get(itemSubject.get(id) ?? "") === e.current_semester).length;
    const totalCur = itemsPerSemester.get(e.current_semester) ?? 0;
    const held = heldByBatch.get(e.batch_id) ?? 0;
    const prof = e.profile as { full_name: string; email: string | null; last_login_at: string | null } | null;
    return {
      enrolmentUuid: e.id,
      enrolmentId: e.enrolment_id,
      name: prof?.full_name ?? "—",
      email: prof?.email ?? null,
      batch: batchLabel.get(e.batch_id) ?? "",
      semester: e.current_semester,
      status: e.status,
      semesterCompletion: pct(doneCur, totalCur),
      overallCompletion: pct(mine.length, items.length),
      doneItems: mine.length,
      totalItems: items.length,
      quizAvg: avg(quizPct.get(e.student_id) ?? []),
      attendance: held ? pct(presentBy.get(e.student_id) ?? 0, held) : null,
      cgpa: e.cgpa != null ? Number(e.cgpa) : null,
      risk: risks.get(e.student_id)?.level ?? "low",
      lastLogin: prof?.last_login_at ?? null,
    };
  });

  const activeL = learners.filter((l) => ACTIVEISH.has(l.status));
  const buckets = [["0–25%", 0, 25], ["25–50%", 25, 50], ["50–75%", 50, 75], ["75–100%", 75, 101]] as const;
  const semNumbers = [...new Set(learners.map((l) => l.semester))].sort((a, b) => a - b);
  return {
    program,
    batches: (batches ?? []).map((b) => ({ id: b.id, label: b.intake_label })),
    learners,
    summary: {
      learners: learners.length,
      active: activeL.length,
      avgSemesterCompletion: avg(activeL.map((l) => l.semesterCompletion)) ?? 0,
      avgQuiz: avg(activeL.flatMap((l) => (l.quizAvg != null ? [l.quizAvg] : []))),
      avgAttendance: avg(activeL.flatMap((l) => (l.attendance != null ? [l.attendance] : []))),
      atRisk: activeL.filter((l) => l.risk !== "low").length,
      avgCgpa: avg(learners.flatMap((l) => (l.cgpa ? [l.cgpa] : []))),
    },
    distribution: buckets.map(([label, lo, hi]) => ({ label, value: activeL.filter((l) => l.semesterCompletion >= lo && l.semesterCompletion < hi).length })),
    bySemester: semNumbers.map((n) => ({ label: `Semester ${n}`, value: avg(activeL.filter((l) => l.semester === n).map((l) => l.semesterCompletion)) ?? 0 })),
    subjectsBySemester: [...new Set((subjects ?? []).map((s) => subjSem.get(s.id) ?? 0))].sort((a, b) => a - b).map((n) => ({
      semester: n,
      subjects: (subjects ?? []).filter((s) => subjSem.get(s.id) === n).map((s) => ({ id: s.id, code: s.code, name: s.name, items: itemsPerSubject.get(s.id) ?? 0 })),
    })),
  };
}

/** Per-subject completion for one learner (used on the admin student page). */
export async function subjectCompletionForStudent(db: Db, programId: string, studentId: string, upToSemester: number) {
  const { data: subjects } = await db.from("subjects").select("id, code, name, semester:semesters(number)").eq("program_id", programId).order("code");
  const subs = (subjects ?? []).filter((s) => (s.semester?.number ?? 0) <= upToSemester);
  if (!subs.length) return [];
  const { data: items } = await db.from("content_items").select("id, chapter:chapters!inner(module:modules!inner(subject_id))").in("chapter.module.subject_id", subs.map((s) => s.id)).not("published_at", "is", null).is("deleted_at", null).limit(5000);
  const itemSubject = new Map((items ?? []).map((i) => [i.id, i.chapter?.module?.subject_id ?? ""]));
  const { data: prog } = itemSubject.size ? await db.from("content_progress").select("content_item_id").eq("student_id", studentId).eq("completed", true).in("content_item_id", [...itemSubject.keys()]) : { data: [] as { content_item_id: string }[] };
  const doneBy = new Map<string, number>();
  (prog ?? []).forEach((p) => { const s = itemSubject.get(p.content_item_id) ?? ""; doneBy.set(s, (doneBy.get(s) ?? 0) + 1); });
  const totalBy = new Map<string, number>();
  itemSubject.forEach((s) => totalBy.set(s, (totalBy.get(s) ?? 0) + 1));
  return subs.map((s) => ({ semester: s.semester?.number ?? 0, code: s.code, name: s.name, done: doneBy.get(s.id) ?? 0, total: totalBy.get(s.id) ?? 0, pct: pct(doneBy.get(s.id) ?? 0, totalBy.get(s.id) ?? 0) })).sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
}
