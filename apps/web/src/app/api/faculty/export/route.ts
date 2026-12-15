import { NextResponse } from "next/server";
import { z } from "zod";
import * as XLSX from "xlsx";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { mySubjectIds } from "@/lib/faculty/guard";
import { subjectAnalytics } from "@/lib/faculty/analytics";
import { toCsv } from "@/lib/faculty/csv";
import { logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const REPORTS = ["engagement", "inactive", "velocity", "at_risk", "attendance", "consumption", "quiz_attempts", "submissions", "submission_file", "feedback"] as const;

/**
 * GET /api/faculty/export?report=<name>&subject=<id>[&batch=<id>][&assignment=<id>][&format=csv|xlsx]
 * Builds the same datasets as the analytics page and streams CSV/XLSX. `submission_file` redirects to a signed Storage URL.
 */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => r === "faculty" || r === "super_admin")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const q = z.object({ report: z.enum(REPORTS), subject: z.string().uuid().optional(), batch: z.string().uuid().optional(), assignment: z.string().uuid().optional(), id: z.string().uuid().optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).safeParse(Object.fromEntries(url.searchParams));
  if (!q.success) return NextResponse.json({ error: "Bad request", issues: q.error.issues }, { status: 400 });
  const { report, subject, batch, assignment, id, format } = q.data;
  const supabase = await createClient();
  const ids = await mySubjectIds();

  if (report === "submission_file") {
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const { data: sub } = await supabase.from("submissions").select("file_ref, assignment:assignments(subject_id)").eq("id", id).maybeSingle();
    if (!sub?.file_ref || !sub.assignment || !ids.includes(sub.assignment.subject_id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { data: signed } = await supabase.storage.from("submissions").createSignedUrl(sub.file_ref, 600);
    if (!signed) return NextResponse.json({ error: "Cannot sign file" }, { status: 500 });
    return NextResponse.redirect(signed.signedUrl);
  }

  let rows: Record<string, unknown>[] = [];
  let name: string = report;
  if (report === "submissions") {
    if (!assignment) return NextResponse.json({ error: "assignment required" }, { status: 400 });
    const { data: a } = await supabase.from("assignments").select("id, title, subject_id, due_at, max_marks").eq("id", assignment).maybeSingle();
    if (!a || !ids.includes(a.subject_id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { data: subs } = await supabase.from("submissions").select("id, attempt_no, submitted_at, similarity_score, marks, feedback, graded_at, rubric_scores, student:profiles!submissions_student_id_fkey(full_name, email)").eq("assignment_id", assignment).order("submitted_at").limit(5000);
    rows = (subs ?? []).map((s) => ({ student: s.student?.full_name ?? "", email: s.student?.email ?? "", attempt: s.attempt_no, submitted_at: s.submitted_at, late: a.due_at ? new Date(s.submitted_at) > new Date(a.due_at) : false, similarity_percent: s.similarity_score ?? "", marks: s.marks ?? "", max_marks: a.max_marks, graded_at: s.graded_at ?? "", feedback: s.feedback ?? "", rubric: JSON.stringify(s.rubric_scores ?? {}) }));
    name = `submissions-${a.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  } else {
    if (!subject || !ids.includes(subject)) return NextResponse.json({ error: "subject required / not assigned" }, { status: 400 });
    const an = await subjectAnalytics(subject, batch ?? null, { riskCap: 100 });
    const map: Record<string, Record<string, unknown>[]> = {
      engagement: an.engagement.map((e) => ({ student: e.name, content_completion_pct: Math.round(e.content), quiz_avg_pct: Math.round(e.quiz), forum_score: Math.round(e.forum), attendance_pct: Math.round(e.attendance), engagement_score: e.score })),
      inactive: an.inactive.map((i) => ({ student: i.name, email: i.email ?? "", last_login_at: i.last_login_at ?? "never", days_inactive: i.days === 999 ? "never logged in" : i.days })),
      velocity: an.velocity.map((v) => ({ student: v.name, completed_items: v.completed, batch_median: v.median, label: v.label })),
      at_risk: an.atRisk.map((r) => ({ student: r.name, risk_score: r.score, level: r.level, reasons: r.reasons.join("; ") })),
      attendance: an.attendanceTrend.map((t) => ({ session: t.session, date: t.date, present: t.present, total: t.total, attendance_pct: Math.round(t.pct) })),
      consumption: an.consumption.map((c) => ({ chapter: c.chapter, items: c.items, views: c.views, watch_minutes: c.watchMinutes, completions: c.completions })),
      quiz_attempts: an.quizDistribution.map((b) => ({ score_band: b.bucket, attempts: b.count })),
      feedback: an.feedback.averages.map((f) => ({ question: f.key, average_rating: Number(f.avg.toFixed(2)), responses: an.feedback.responses })),
    };
    rows = map[report] ?? [];
  }
  await logActivity("analytics.export", "report", report, { subject, batch, assignment, format, rows: rows.length });
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ note: "No data" }]), report.slice(0, 31));
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}-${stamp}.xlsx"` } });
  }
  return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-${stamp}.csv"` } });
}
