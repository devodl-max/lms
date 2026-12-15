import "server-only";
import { riskMap } from "@/lib/risk";
import type { createAdminClient } from "@/lib/supabase/server";

export type AdminClient = ReturnType<typeof createAdminClient>;
export type ReportFilters = { program?: string; batch?: string; from?: string; to?: string };
export type ReportRow = Record<string, string | number | boolean | null>;
export type ReportResult = { columns: string[]; rows: ReportRow[]; /** optional chart series label/value */ chart?: { label: string; value: number }[] };
export type ReportDef = { key: ReportKey; label: string; description: string; group: "academic" | "finance" | "people" | "compliance"; hasChart?: boolean; run: (admin: AdminClient, f: ReportFilters) => Promise<ReportResult> };

export const REPORT_KEYS = ["enrolment", "attendance", "engagement", "performance", "progress", "dropout_risk", "fee_collection", "exam_summary", "mentor_coverage", "faculty_activity", "feedback_summary", "nirf_ugc"] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];
export function isReportKey(k: string): k is ReportKey { return (REPORT_KEYS as readonly string[]).includes(k); }

const MAX = 10000;
const ACTIVE = ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"];

type Enrol = { id: string; student_id: string; enrolment_id: string; status: string; current_semester: number; credits_earned: number; cgpa: number | null; created_at: string; program_id: string; batch_id: string; programs: { code: string; name: string } | null; batches: { intake_label: string } | null };

/** Enrolments in scope (program/batch/date filters), max 10k. */
async function scopedEnrolments(admin: AdminClient, f: ReportFilters, statuses?: string[]): Promise<Enrol[]> {
  let q = admin.from("enrolments").select("id, student_id, enrolment_id, status, current_semester, credits_earned, cgpa, created_at, program_id, batch_id, programs(code, name), batches(intake_label)").limit(MAX);
  if (f.program) q = q.eq("program_id", f.program);
  if (f.batch) q = q.eq("batch_id", f.batch);
  if (f.from) q = q.gte("created_at", f.from);
  if (f.to) q = q.lte("created_at", f.to + "T23:59:59");
  if (statuses) q = q.in("status", statuses as never[]);
  const { data } = await q;
  return (data ?? []) as unknown as Enrol[];
}
async function names(admin: AdminClient, ids: string[]) {
  const map = new Map<string, { full_name: string; email: string | null; last_login_at: string | null; mobile: string | null }>();
  const uniq = Array.from(new Set(ids));
  for (let i = 0; i < uniq.length; i += 500) {
    const { data } = await admin.from("profiles").select("id, full_name, email, last_login_at, mobile").in("id", uniq.slice(i, i + 500));
    (data ?? []).forEach((p) => map.set(p.id, p));
  }
  return map;
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
function tally<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>();
  rows.forEach((r) => m.set(key(r), (m.get(key(r)) ?? 0) + 1));
  return Array.from(m.entries()).map(([label, value]) => ({ label, value }));
}

export const REPORTS: Record<ReportKey, ReportDef> = {
  enrolment: {
    key: "enrolment", label: "Enrolment", description: "Students by program, batch, semester and lifecycle status.", group: "academic", hasChart: true,
    async run(admin, f) {
      const enr = await scopedEnrolments(admin, f);
      const p = await names(admin, enr.map((e) => e.student_id));
      const rows = enr.map((e) => ({ enrolment_id: e.enrolment_id, student: p.get(e.student_id)?.full_name ?? "", email: p.get(e.student_id)?.email ?? "", program: e.programs?.code ?? "", batch: e.batches?.intake_label ?? "", semester: e.current_semester, status: e.status, credits: e.credits_earned, cgpa: e.cgpa, enrolled_on: e.created_at.slice(0, 10) }));
      return { columns: Object.keys(rows[0] ?? { enrolment_id: "" }), rows, chart: tally(enr, (e) => e.status) };
    },
  },
  attendance: {
    key: "attendance", label: "Attendance", description: "Per-student live-class attendance percentage.", group: "academic", hasChart: true,
    async run(admin, f) {
      const enr = await scopedEnrolments(admin, f, ACTIVE);
      const batchIds = Array.from(new Set(enr.map((e) => e.batch_id)));
      const { data: bss } = batchIds.length ? await admin.from("batch_semesters").select("id, batch_id").in("batch_id", batchIds) : { data: [] };
      const bsIds = (bss ?? []).map((b) => b.id);
      let sq = admin.from("sessions").select("id, batch_semester_id").eq("status", "completed").limit(MAX);
      if (bsIds.length) sq = sq.in("batch_semester_id", bsIds);
      if (f.from) sq = sq.gte("starts_at", f.from);
      if (f.to) sq = sq.lte("starts_at", f.to + "T23:59:59");
      const { data: sessions } = await sq;
      const sessIds = (sessions ?? []).map((s) => s.id);
      const { data: att } = sessIds.length ? await admin.from("attendance").select("session_id, student_id, present").in("session_id", sessIds).limit(MAX) : { data: [] };
      const p = await names(admin, enr.map((e) => e.student_id));
      const sessByBatch = new Map<string, number>();
      (sessions ?? []).forEach((s) => { const b = (bss ?? []).find((x) => x.id === s.batch_semester_id)?.batch_id ?? ""; sessByBatch.set(b, (sessByBatch.get(b) ?? 0) + 1); });
      const rows = enr.map((e) => { const mine = (att ?? []).filter((a) => a.student_id === e.student_id); const present = mine.filter((a) => a.present).length; const total = sessByBatch.get(e.batch_id) ?? 0; return { enrolment_id: e.enrolment_id, student: p.get(e.student_id)?.full_name ?? "", program: e.programs?.code ?? "", batch: e.batches?.intake_label ?? "", sessions_held: total, attended: present, attendance_pct: pct(present, total) }; });
      const buckets = [["<50%", (r: number) => r < 50], ["50–75%", (r: number) => r >= 50 && r < 75], ["≥75%", (r: number) => r >= 75]] as const;
      return { columns: ["enrolment_id", "student", "program", "batch", "sessions_held", "attended", "attendance_pct"], rows, chart: buckets.map(([label, fn]) => ({ label, value: rows.filter((r) => fn(r.attendance_pct)).length })) };
    },
  },
  engagement: {
    key: "engagement", label: "Engagement", description: "Content views, watch time, forum posts and quiz attempts per student.", group: "academic",
    async run(admin, f) {
      const enr = await scopedEnrolments(admin, f, ACTIVE);
      const sids = enr.map((e) => e.student_id);
      const [{ data: cp }, { data: fp }, { data: qa }] = await Promise.all([
        sids.length ? admin.from("content_progress").select("student_id, watch_seconds, completed").in("student_id", sids.slice(0, 1000)).limit(MAX) : { data: [] },
        sids.length ? admin.from("forum_posts").select("author_id").in("author_id", sids.slice(0, 1000)).limit(MAX) : { data: [] },
        sids.length ? admin.from("quiz_attempts").select("student_id").in("student_id", sids.slice(0, 1000)).limit(MAX) : { data: [] },
      ]);
      const p = await names(admin, sids);
      const rows = enr.map((e) => { const mine = (cp ?? []).filter((c) => c.student_id === e.student_id); return { enrolment_id: e.enrolment_id, student: p.get(e.student_id)?.full_name ?? "", program: e.programs?.code ?? "", items_viewed: mine.length, items_completed: mine.filter((c) => c.completed).length, watch_hours: Math.round(mine.reduce((a, c) => a + c.watch_seconds, 0) / 36) / 100, forum_posts: (fp ?? []).filter((x) => x.author_id === e.student_id).length, quiz_attempts: (qa ?? []).filter((x) => x.student_id === e.student_id).length, last_login: p.get(e.student_id)?.last_login_at?.slice(0, 10) ?? "" }; });
      return { columns: ["enrolment_id", "student", "program", "items_viewed", "items_completed", "watch_hours", "forum_posts", "quiz_attempts", "last_login"], rows };
    },
  },
  performance: {
    key: "performance", label: "Performance (results)", description: "Published subject results with grades and SGPA.", group: "academic", hasChart: true,
    async run(admin, f) {
      const enr = await scopedEnrolments(admin, f);
      const eids = enr.map((e) => e.id);
      const { data: res } = eids.length ? await admin.from("results").select("enrolment_id, subject_id, internal_marks, external_marks, total, grade, status, published, batch_semester_id, subjects(code, name)").in("enrolment_id", eids.slice(0, 1000)).limit(MAX) : { data: [] };
      const p = await names(admin, enr.map((e) => e.student_id));
      const rows = (res ?? []).map((r) => { const e = enr.find((x) => x.id === r.enrolment_id)!; const s = r.subjects as unknown as { code: string; name: string } | null; return { enrolment_id: e.enrolment_id, student: p.get(e.student_id)?.full_name ?? "", program: e.programs?.code ?? "", subject: s?.code ?? "", subject_name: s?.name ?? "", internal: Number(r.internal_marks), external: Number(r.external_marks), total: Number(r.total), grade: r.grade ?? "", result: r.status, published: r.published }; });
      return { columns: ["enrolment_id", "student", "program", "subject", "subject_name", "internal", "external", "total", "grade", "result", "published"], rows, chart: tally(rows, (r) => r.grade || "-") };
    },
  },
  progress: {
    key: "progress", label: "Progress (content completion)", description: "Completed vs published content items per student.", group: "academic",
    async run(admin, f) {
      const enr = await scopedEnrolments(admin, f, ACTIVE);
      const progIds = Array.from(new Set(enr.map((e) => e.program_id)));
      const { data: items } = progIds.length ? await admin.from("content_items").select("id, chapters!inner(modules!inner(subjects!inner(program_id)))").not("published_at", "is", null).is("deleted_at", null).limit(MAX) : { data: [] };
      const totalByProg = new Map<string, number>();
      (items ?? []).forEach((i) => { const pid = (i.chapters as unknown as { modules: { subjects: { program_id: string } } }).modules.subjects.program_id; totalByProg.set(pid, (totalByProg.get(pid) ?? 0) + 1); });
      const sids = enr.map((e) => e.student_id);
      const { data: cp } = sids.length ? await admin.from("content_progress").select("student_id, completed").eq("completed", true).in("student_id", sids.slice(0, 1000)).limit(MAX) : { data: [] };
      const p = await names(admin, sids);
      const rows = enr.map((e) => { const done = (cp ?? []).filter((c) => c.student_id === e.student_id).length; const total = totalByProg.get(e.program_id) ?? 0; return { enrolment_id: e.enrolment_id, student: p.get(e.student_id)?.full_name ?? "", program: e.programs?.code ?? "", semester: e.current_semester, completed: done, published_items: total, completion_pct: pct(done, total) }; });
      return { columns: ["enrolment_id", "student", "program", "semester", "completed", "published_items", "completion_pct"], rows };
    },
  },
  dropout_risk: {
    key: "dropout_risk", label: "Dropout risk", description: "Risk score (0–100) with reasons, via dropout_risk() for up to 300 students.", group: "people", hasChart: true,
    async run(admin, f) {
      const enr = (await scopedEnrolments(admin, f, ACTIVE)).slice(0, 300);
      const p = await names(admin, enr.map((e) => e.student_id));
      const rows: ReportRow[] = [];
      const risks = await riskMap(admin, enr.map((e) => e.student_id));
      for (const e of enr) {
        const r = risks.get(e.student_id) ?? { score: 0, level: "low", reasons: [] as string[] };
        rows.push({ enrolment_id: e.enrolment_id, student: p.get(e.student_id)?.full_name ?? "", program: e.programs?.code ?? "", batch: e.batches?.intake_label ?? "", score: r.score ?? 0, level: r.level ?? "low", reasons: (r.reasons ?? []).join("; ") });
      }
      rows.sort((a, b) => Number(b.score) - Number(a.score));
      return { columns: ["enrolment_id", "student", "program", "batch", "score", "level", "reasons"], rows, chart: ["high", "medium", "low"].map((l) => ({ label: l, value: rows.filter((r) => r.level === l).length })) };
    },
  },
  fee_collection: {
    key: "fee_collection", label: "Fee collection", description: "Captured payments with invoice, student and receipt.", group: "finance", hasChart: true,
    async run(admin, f) {
      let q = admin.from("payments").select("id, student_id, amount, gateway, receipt_no, created_at, invoices(invoice_no, description, enrolment_id)").eq("status", "captured").order("created_at", { ascending: false }).limit(MAX);
      if (f.from) q = q.gte("created_at", f.from);
      if (f.to) q = q.lte("created_at", f.to + "T23:59:59");
      const { data: pays } = await q;
      const enr = (f.program || f.batch) ? await scopedEnrolments(admin, { program: f.program, batch: f.batch }) : null;
      const okEnrol = enr ? new Set(enr.map((e) => e.id)) : null;
      const list = (pays ?? []).filter((p) => !okEnrol || okEnrol.has((p.invoices as unknown as { enrolment_id: string | null } | null)?.enrolment_id ?? ""));
      const p = await names(admin, list.map((x) => x.student_id));
      const rows = list.map((x) => { const inv = x.invoices as unknown as { invoice_no: string; description: string | null } | null; return { date: x.created_at.slice(0, 10), receipt_no: x.receipt_no ?? "", invoice_no: inv?.invoice_no ?? "", description: inv?.description ?? "", student: p.get(x.student_id)?.full_name ?? "", gateway: x.gateway, amount: Number(x.amount) }; });
      const byMonth = new Map<string, number>();
      rows.forEach((r) => byMonth.set(String(r.date).slice(0, 7), (byMonth.get(String(r.date).slice(0, 7)) ?? 0) + Number(r.amount)));
      return { columns: ["date", "receipt_no", "invoice_no", "description", "student", "gateway", "amount"], rows, chart: Array.from(byMonth.entries()).sort().map(([label, value]) => ({ label, value })) };
    },
  },
  exam_summary: {
    key: "exam_summary", label: "Exam summary", description: "Per exam: registrations, attempts, submissions, flagged attempts, average auto-score.", group: "academic",
    async run(admin, f) {
      let q = admin.from("exams").select("id, starts_at, max_marks, subjects(code, name), exam_schedules(name, type, batch_semesters(batch_id, batches(intake_label, program_id, programs(code))))").order("starts_at", { ascending: false }).limit(1000);
      if (f.from) q = q.gte("starts_at", f.from);
      if (f.to) q = q.lte("starts_at", f.to + "T23:59:59");
      const { data: exams } = await q;
      const list = (exams ?? []).filter((e) => { const bs = (e.exam_schedules as unknown as { batch_semesters: { batch_id: string; batches: { program_id: string } } } | null)?.batch_semesters; return (!f.program || bs?.batches.program_id === f.program) && (!f.batch || bs?.batch_id === f.batch); });
      const ids = list.map((e) => e.id);
      const [{ data: regs }, { data: atts }] = await Promise.all([
        ids.length ? admin.from("exam_registrations").select("exam_id").in("exam_id", ids).limit(MAX) : { data: [] },
        ids.length ? admin.from("exam_attempts").select("exam_id, status, auto_score, flags").in("exam_id", ids).limit(MAX) : { data: [] },
      ]);
      const rows = list.map((e) => { const s = e.subjects as unknown as { code: string; name: string } | null; const sch = e.exam_schedules as unknown as { name: string; type: string; batch_semesters: { batches: { intake_label: string; programs: { code: string } } } } | null; const mine = (atts ?? []).filter((a) => a.exam_id === e.id); const sub = mine.filter((a) => ["submitted", "auto_submitted"].includes(a.status)); return { date: e.starts_at.slice(0, 10), schedule: sch?.name ?? "", type: sch?.type ?? "", program: sch?.batch_semesters?.batches?.programs?.code ?? "", batch: sch?.batch_semesters?.batches?.intake_label ?? "", subject: s?.code ?? "", registrations: (regs ?? []).filter((r) => r.exam_id === e.id).length, attempts: mine.length, submitted: sub.length, terminated: mine.filter((a) => a.status === "terminated").length, flagged: mine.filter((a) => ((a.flags as unknown[]) ?? []).length > 0).length, avg_auto_score: sub.length ? Math.round((sub.reduce((x, a) => x + Number(a.auto_score ?? 0), 0) / sub.length) * 10) / 10 : 0, max_marks: Number(e.max_marks) }; });
      return { columns: ["date", "schedule", "type", "program", "batch", "subject", "registrations", "attempts", "submitted", "terminated", "flagged", "avg_auto_score", "max_marks"], rows };
    },
  },
  mentor_coverage: {
    key: "mentor_coverage", label: "Mentor coverage", description: "Load per mentor against the cap and unassigned active students.", group: "people", hasChart: true,
    async run(admin, f) {
      const { data: cap } = await admin.from("platform_settings").select("value").eq("key", "mentor_cap").maybeSingle();
      const capN = Number(cap?.value ?? 250) || 250;
      const { data: mentors } = await admin.from("profiles").select("id, full_name, email, is_active").contains("roles", ["mentor"]).limit(2000);
      const { data: ma } = await admin.from("mentor_assignments").select("mentor_id, student_id").eq("active", true).limit(MAX);
      const { data: inter } = await admin.from("mentor_interactions").select("mentor_id").gte("occurred_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(MAX);
      const enr = await scopedEnrolments(admin, f, ACTIVE);
      const assigned = new Set((ma ?? []).map((m) => m.student_id));
      const rows = (mentors ?? []).map((m) => { const load = (ma ?? []).filter((x) => x.mentor_id === m.id).length; return { mentor: m.full_name, email: m.email ?? "", active: m.is_active, learners: load, cap: capN, load_pct: pct(load, capN), at_cap: load >= capN, interactions_30d: (inter ?? []).filter((i) => i.mentor_id === m.id).length }; });
      rows.push({ mentor: "(unassigned students in scope)", email: "", active: true, learners: enr.filter((e) => !assigned.has(e.student_id)).length, cap: capN, load_pct: 0, at_cap: false, interactions_30d: 0 });
      return { columns: ["mentor", "email", "active", "learners", "cap", "load_pct", "at_cap", "interactions_30d"], rows, chart: rows.filter((r) => r.email).map((r) => ({ label: String(r.mentor), value: Number(r.learners) })) };
    },
  },
  faculty_activity: {
    key: "faculty_activity", label: "Faculty activity", description: "Subjects taught, sessions, content uploads, grading, forum replies and last login per faculty.", group: "people",
    async run(admin, f) {
      const { data: fac } = await admin.from("profiles").select("id, full_name, email, last_login_at").contains("roles", ["faculty"]).limit(2000);
      const ids = (fac ?? []).map((x) => x.id);
      const since = f.from ?? new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
      const until = (f.to ?? new Date().toISOString().slice(0, 10)) + "T23:59:59";
      const [{ data: sf }, { data: sess }, { data: ci }, { data: graded }, { data: posts }] = await Promise.all([
        ids.length ? admin.from("subject_faculty").select("faculty_id").in("faculty_id", ids).limit(MAX) : { data: [] },
        ids.length ? admin.from("sessions").select("faculty_id").in("faculty_id", ids).gte("starts_at", since).lte("starts_at", until).limit(MAX) : { data: [] },
        ids.length ? admin.from("content_items").select("created_by").in("created_by", ids).gte("created_at", since).lte("created_at", until).limit(MAX) : { data: [] },
        ids.length ? admin.from("submissions").select("graded_by").in("graded_by", ids).gte("graded_at", since).lte("graded_at", until).limit(MAX) : { data: [] },
        ids.length ? admin.from("forum_posts").select("author_id").in("author_id", ids).gte("created_at", since).lte("created_at", until).limit(MAX) : { data: [] },
      ]);
      const rows = (fac ?? []).map((x) => ({ faculty: x.full_name, email: x.email ?? "", subjects: (sf ?? []).filter((s) => s.faculty_id === x.id).length, sessions: (sess ?? []).filter((s) => s.faculty_id === x.id).length, content_uploaded: (ci ?? []).filter((c) => c.created_by === x.id).length, submissions_graded: (graded ?? []).filter((g) => g.graded_by === x.id).length, forum_replies: (posts ?? []).filter((p) => p.author_id === x.id).length, last_login: x.last_login_at?.slice(0, 10) ?? "", window: `${since} → ${until.slice(0, 10)}` }));
      return { columns: ["faculty", "email", "subjects", "sessions", "content_uploaded", "submissions_graded", "forum_replies", "last_login", "window"], rows };
    },
  },
  feedback_summary: {
    key: "feedback_summary", label: "Feedback summary", description: "End-of-subject / end-of-semester feedback: responses and average rating per subject.", group: "compliance", hasChart: true,
    async run(admin, f) {
      let q = admin.from("feedback_forms").select("type, subject_id, ratings, created_at, subjects(code, name, program_id)").limit(MAX);
      if (f.from) q = q.gte("created_at", f.from);
      if (f.to) q = q.lte("created_at", f.to + "T23:59:59");
      const { data: fb } = await q;
      const list = (fb ?? []).filter((x) => !f.program || (x.subjects as unknown as { program_id: string } | null)?.program_id === f.program);
      const groups = new Map<string, { code: string; name: string; type: string; n: number; sum: number; cnt: number }>();
      for (const x of list) {
        const s = x.subjects as unknown as { code: string; name: string } | null;
        const key = `${x.subject_id ?? "sem"}|${x.type}`;
        const g = groups.get(key) ?? { code: s?.code ?? "(semester)", name: s?.name ?? "End of semester", type: x.type, n: 0, sum: 0, cnt: 0 };
        g.n++;
        Object.values((x.ratings as Record<string, unknown>) ?? {}).forEach((v) => { const n = Number(v); if (Number.isFinite(n)) { g.sum += n; g.cnt++; } });
        groups.set(key, g);
      }
      const rows = Array.from(groups.values()).map((g) => ({ subject: g.code, name: g.name, type: g.type, responses: g.n, avg_rating: g.cnt ? Math.round((g.sum / g.cnt) * 100) / 100 : 0 }));
      return { columns: ["subject", "name", "type", "responses", "avg_rating"], rows, chart: rows.map((r) => ({ label: String(r.subject), value: Number(r.avg_rating) })) };
    },
  },
  nirf_ugc: {
    key: "nirf_ugc", label: "NIRF / UGC summary", description: "Headline counts for annual UGC-DEB / NIRF submissions.", group: "compliance", hasChart: true,
    async run(admin, f) {
      const count = async (table: "programs" | "batches" | "certificates" | "exams" | "sessions" | "content_items" | "support_tickets" | "proctoring_sessions") => {
        const { count: c } = await admin.from(table).select("*", { count: "exact", head: true });
        return c ?? 0;
      };
      const enr = await scopedEnrolments(admin, f);
      const byStatus = tally(enr, (e) => e.status);
      const [programs, batches, faculty, mentors, certs, exams, sessions, content, tickets, proc] = await Promise.all([
        count("programs"), count("batches"), admin.from("profiles").select("id", { count: "exact", head: true }).contains("roles", ["faculty"]).then((r) => r.count ?? 0), admin.from("profiles").select("id", { count: "exact", head: true }).contains("roles", ["mentor"]).then((r) => r.count ?? 0),
        count("certificates"), count("exams"), count("sessions"), count("content_items"), count("support_tickets"), count("proctoring_sessions"),
      ]);
      const rows: ReportRow[] = [
        { metric: "Programs offered (ODL/online)", value: programs }, { metric: "Batches / intakes", value: batches },
        { metric: "Students in scope", value: enr.length }, ...byStatus.map((s) => ({ metric: `Students – ${s.label}`, value: s.value })),
        { metric: "Students with CGPA ≥ 7.5", value: enr.filter((e) => Number(e.cgpa ?? 0) >= 7.5).length },
        { metric: "Faculty", value: faculty }, { metric: "Mentors (1:250 cap)", value: mentors }, { metric: "Learners per mentor (avg)", value: mentors ? Math.round(enr.length / mentors) : 0 },
        { metric: "Certificates issued (all types)", value: certs }, { metric: "Exams conducted", value: exams }, { metric: "Live sessions scheduled", value: sessions },
        { metric: "Content items", value: content }, { metric: "Proctored sessions retained (5y)", value: proc }, { metric: "Support tickets", value: tickets },
      ];
      return { columns: ["metric", "value"], rows, chart: byStatus };
    },
  },
};
