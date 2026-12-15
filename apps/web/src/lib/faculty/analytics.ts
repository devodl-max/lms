import "server-only";
import { riskMap } from "@/lib/risk";
import { createClient } from "@/lib/supabase/server";
import { mySubjects, platformSetting, subjectStudentIds } from "./guard";
import { isCorrect, type QuestionAnswer } from "./questions";

export type StudentRow = { id: string; full_name: string; email: string | null; last_login_at: string | null };
export type Bucket = { bucket: string; count: number };

export type SubjectAnalytics = {
  subjectId: string;
  batchId: string | null;
  students: StudentRow[];
  consumption: { chapter: string; views: number; watchMinutes: number; completions: number; items: number }[];
  quizDistribution: Bucket[];
  quizSummary: { attempts: number; avg: number; passRate: number };
  assignmentDistribution: Bucket[];
  attendanceTrend: { session: string; date: string; present: number; total: number; pct: number }[];
  velocity: { student_id: string; name: string; completed: number; median: number; label: string }[];
  inactive: { id: string; name: string; email: string | null; last_login_at: string | null; days: number }[];
  inactiveThreshold: number;
  engagement: { id: string; name: string; content: number; quiz: number; forum: number; attendance: number; score: number }[];
  atRisk: { id: string; name: string; score: number; level: string; reasons: string[] }[];
  forum: { threads: number; posts: number; top: { name: string; posts: number }[] };
  feedback: { responses: number; averages: { key: string; avg: number }[] };
  questionDifficulty: { question: string; type: string; attempts: number; correctRate: number }[];
};

const bucketize = (values: number[], step = 20): Bucket[] => {
  const labels = Array.from({ length: 100 / step }, (_, i) => `${i * step}-${(i + 1) * step}%`);
  const counts = labels.map(() => 0);
  values.forEach((v) => { const i = Math.min(labels.length - 1, Math.max(0, Math.floor(v / step))); counts[i]++; });
  return labels.map((bucket, i) => ({ bucket, count: counts[i] }));
};

export async function subjectAnalytics(subjectId: string, batchId: string | null, opts: { riskCap?: number } = {}): Promise<SubjectAnalytics> {
  const supabase = await createClient();
  const threshold = Number(await platformSetting("inactive_days_threshold", 7)) || 7;
  const studentIds = await subjectStudentIds(subjectId, batchId);
  const idsCapped = studentIds.slice(0, 1000);

  const [{ data: profiles }, { data: chapters }, { data: quizzes }, { data: assignments }, { data: threads }, { data: feedback }] = await Promise.all([
    idsCapped.length ? supabase.from("profiles").select("id, full_name, email, last_login_at").in("id", idsCapped) : Promise.resolve({ data: [] as StudentRow[] }),
    supabase.from("chapters").select("id, title, order, module:modules!inner(subject_id, order, title)").eq("module.subject_id", subjectId),
    supabase.from("quizzes").select("id, title, chapter_id, subject_id, question_ids, chapter:chapters(module:modules(subject_id))"),
    supabase.from("assignments").select("id, title, max_marks").eq("subject_id", subjectId),
    supabase.from("forum_threads").select("id").eq("subject_id", subjectId),
    supabase.from("feedback_forms").select("ratings").eq("subject_id", subjectId),
  ]);
  const students = (profiles ?? []) as StudentRow[];
  const name = new Map(students.map((s) => [s.id, s.full_name || s.email || s.id.slice(0, 8)]));
  const chapterList = (chapters ?? []).sort((a, b) => (a.module?.order ?? 0) - (b.module?.order ?? 0) || a.order - b.order);
  const chapterIds = chapterList.map((c) => c.id);
  const subjectQuizzes = (quizzes ?? []).filter((q) => q.subject_id === subjectId || q.chapter?.module?.subject_id === subjectId);

  const [{ data: items }, { data: quizAttempts }, { data: submissions }, { data: sessions }, { data: posts }] = await Promise.all([
    chapterIds.length ? supabase.from("content_items").select("id, chapter_id, type").in("chapter_id", chapterIds).is("deleted_at", null).not("published_at", "is", null) : Promise.resolve({ data: [] as { id: string; chapter_id: string; type: string }[] }),
    subjectQuizzes.length ? supabase.from("quiz_attempts").select("id, quiz_id, student_id, score, max_score, passed, question_ids, answers").in("quiz_id", subjectQuizzes.map((q) => q.id)).not("submitted_at", "is", null).limit(5000) : Promise.resolve({ data: [] as never[] }),
    (assignments ?? []).length ? supabase.from("submissions").select("id, assignment_id, student_id, marks").in("assignment_id", (assignments ?? []).map((a) => a.id)).limit(5000) : Promise.resolve({ data: [] as never[] }),
    supabase.from("sessions").select("id, title, starts_at, status, batch_semester:batch_semesters(batch_id)").eq("subject_id", subjectId).eq("status", "completed").order("starts_at").limit(60),
    (threads ?? []).length ? supabase.from("forum_posts").select("id, author_id, thread_id").in("thread_id", (threads ?? []).map((t) => t.id)).limit(5000) : Promise.resolve({ data: [] as never[] }),
  ]);
  const itemIds = (items ?? []).map((i) => i.id);
  const sessionList = (sessions ?? []).filter((s) => !batchId || s.batch_semester?.batch_id === batchId);

  const [{ data: progress }, { data: attendance }] = await Promise.all([
    itemIds.length ? supabase.from("content_progress").select("student_id, content_item_id, watch_seconds, completed").in("content_item_id", itemIds).limit(20000) : Promise.resolve({ data: [] as never[] }),
    sessionList.length ? supabase.from("attendance").select("session_id, student_id, present").in("session_id", sessionList.map((s) => s.id)).limit(20000) : Promise.resolve({ data: [] as never[] }),
  ]);
  const studentSet = new Set(studentIds);
  const prog = (progress ?? []).filter((p) => studentSet.has(p.student_id));
  const att = (attendance ?? []).filter((a) => studentSet.has(a.student_id));

  // Content consumption per chapter
  const itemChapter = new Map((items ?? []).map((i) => [i.id, i.chapter_id]));
  const consumption = chapterList.map((c) => {
    const rows = prog.filter((p) => itemChapter.get(p.content_item_id) === c.id);
    return { chapter: `${c.module?.title ? c.module.title + " › " : ""}${c.title}`, views: rows.length, watchMinutes: Math.round(rows.reduce((s, r) => s + r.watch_seconds, 0) / 60), completions: rows.filter((r) => r.completed).length, items: (items ?? []).filter((i) => i.chapter_id === c.id).length };
  });

  // Quiz distribution + per-question difficulty
  const qa = (quizAttempts ?? []).filter((a) => studentSet.has(a.student_id));
  const pcts = qa.map((a) => (a.max_score ? (Number(a.score ?? 0) / Number(a.max_score)) * 100 : 0));
  const quizSummary = { attempts: qa.length, avg: pcts.length ? pcts.reduce((s, v) => s + v, 0) / pcts.length : 0, passRate: qa.length ? (qa.filter((a) => a.passed).length / qa.length) * 100 : 0 };
  const qIds = [...new Set(qa.flatMap((a) => a.question_ids ?? []))].slice(0, 300);
  const { data: qrows } = qIds.length ? await supabase.from("question_bank").select("id, type, body, answer").in("id", qIds) : { data: [] as never[] };
  const questionDifficulty = (qrows ?? []).map((q) => {
    let attempts = 0, correct = 0;
    qa.forEach((a) => {
      if (!(a.question_ids ?? []).includes(q.id)) return;
      const given = (a.answers as Record<string, unknown> | null)?.[q.id];
      const ok = isCorrect(q.type, q.answer as QuestionAnswer | null, given);
      if (ok === null) return;
      attempts++; if (ok) correct++;
    });
    return { question: ((q.body as { text?: string })?.text ?? "").slice(0, 80), type: q.type, attempts, correctRate: attempts ? (correct / attempts) * 100 : 0 };
  }).filter((q) => q.attempts > 0).sort((a, b) => a.correctRate - b.correctRate).slice(0, 25);

  // Assignment marks distribution
  const maxBy = new Map((assignments ?? []).map((a) => [a.id, Number(a.max_marks) || 100]));
  const subs = (submissions ?? []).filter((s) => studentSet.has(s.student_id) && s.marks != null);
  const assignmentDistribution = bucketize(subs.map((s) => (Number(s.marks) / (maxBy.get(s.assignment_id) ?? 100)) * 100));

  // Attendance trend
  const attendanceTrend = sessionList.map((s) => {
    const rows = att.filter((a) => a.session_id === s.id);
    const present = rows.filter((a) => a.present).length;
    const total = Math.max(rows.length, studentIds.length || rows.length);
    return { session: s.title ?? "Session", date: s.starts_at, present, total, pct: total ? (present / total) * 100 : 0 };
  });

  // Velocity (RPC per batch)
  const velocity: SubjectAnalytics["velocity"] = [];
  const batchIds = batchId ? [batchId] : [...new Set((await mySubjects()).filter((r) => r.subject.id === subjectId).map((r) => r.batch_id).filter((b): b is string => !!b))];
  for (const b of batchIds.slice(0, 5)) {
    const { data } = await supabase.rpc("learner_velocity", { p_batch_id: b });
    (data ?? []).forEach((r) => { if (studentSet.has(r.student_id)) velocity.push({ ...r, name: name.get(r.student_id) ?? r.student_id.slice(0, 8) }); });
  }
  velocity.sort((a, b) => b.completed - a.completed);

  // Inactive
  const now = Date.now();
  const inactive = students.map((s) => ({ id: s.id, name: name.get(s.id)!, email: s.email, last_login_at: s.last_login_at, days: s.last_login_at ? Math.floor((now - new Date(s.last_login_at).getTime()) / 86400000) : 999 })).filter((s) => s.days >= threshold).sort((a, b) => b.days - a.days);

  // Engagement score (content 30 / quiz 30 / forum 10 / attendance 30)
  const publishedCount = itemIds.length || 1;
  const forumCounts = new Map<string, number>();
  (posts ?? []).forEach((p) => forumCounts.set(p.author_id, (forumCounts.get(p.author_id) ?? 0) + 1));
  const engagement = students.map((s) => {
    const content = Math.min(100, (prog.filter((p) => p.student_id === s.id && p.completed).length / publishedCount) * 100);
    const myQ = qa.filter((a) => a.student_id === s.id);
    const quiz = myQ.length ? myQ.reduce((sum, a) => sum + (a.max_score ? (Number(a.score ?? 0) / Number(a.max_score)) * 100 : 0), 0) / myQ.length : 0;
    const forum = Math.min(100, (forumCounts.get(s.id) ?? 0) * 20);
    const myAtt = att.filter((a) => a.student_id === s.id);
    const attendancePct = sessionList.length ? (myAtt.filter((a) => a.present).length / sessionList.length) * 100 : 0;
    return { id: s.id, name: name.get(s.id)!, content, quiz, forum, attendance: attendancePct, score: Math.round(content * 0.3 + quiz * 0.3 + forum * 0.1 + attendancePct * 0.3) };
  }).sort((a, b) => b.score - a.score);

  // At-risk: one batch call for every learner (was one RPC per learner, capped at 100).
  const cap = Math.min(opts.riskCap ?? 5000, 5000);
  const risks = await riskMap(supabase, studentIds.slice(0, cap));
  const riskRows = studentIds.slice(0, cap).map((id) => {
    const r = risks.get(id) ?? { score: 0, level: "low", reasons: [] };
    return { id, name: name.get(id) ?? id.slice(0, 8), score: r.score, level: r.level, reasons: r.reasons };
  });
  const atRisk = riskRows.filter((r) => r.level !== "low").sort((a, b) => b.score - a.score);

  // Forum
  const top = [...forumCounts.entries()].filter(([id]) => studentSet.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ name: name.get(id) ?? id.slice(0, 8), posts: n }));
  const forum = { threads: (threads ?? []).length, posts: (posts ?? []).length, top };

  // Feedback
  const sums = new Map<string, { s: number; n: number }>();
  (feedback ?? []).forEach((f) => Object.entries((f.ratings as Record<string, unknown>) ?? {}).forEach(([k, v]) => { const num = Number(v); if (!Number.isNaN(num)) { const cur = sums.get(k) ?? { s: 0, n: 0 }; sums.set(k, { s: cur.s + num, n: cur.n + 1 }); } }));
  const feedbackSummary = { responses: (feedback ?? []).length, averages: [...sums.entries()].map(([key, v]) => ({ key, avg: v.n ? v.s / v.n : 0 })) };

  return { subjectId, batchId, students, consumption, quizDistribution: bucketize(pcts), quizSummary, assignmentDistribution, attendanceTrend, velocity, inactive, inactiveThreshold: threshold, engagement, atRisk, forum, feedback: feedbackSummary, questionDifficulty };
}

/** The signed-in faculty's own activity this month (uploads, evaluations, forum replies). */
export async function facultyActivity(userId: string) {
  const supabase = await createClient();
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const { data } = await supabase.from("activity_logs").select("action, created_at").eq("user_id", userId).gte("created_at", start.toISOString()).limit(2000);
  const rows = data ?? [];
  const count = (prefixes: string[]) => rows.filter((r) => prefixes.some((p) => r.action.startsWith(p))).length;
  return {
    uploads: count(["content.create", "content.version", "content.publish"]),
    evaluations: count(["evaluation.", "assignment.grade"]),
    forumReplies: count(["forum.reply", "forum.moderate"]),
    quizzes: count(["quiz.", "question."]),
    sessions: count(["session.", "attendance."]),
    total: rows.length,
    since: start.toISOString(),
  };
}
