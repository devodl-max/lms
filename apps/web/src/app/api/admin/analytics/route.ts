import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { hasRole, logActivity } from "@/lib/auth";
import { loadProgramProgress } from "@/lib/analytics/program-progress";

const csv = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV export of /admin/analytics (admins only). */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!hasRole(user, ["admin", "super_admin"])) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const code = p.get("program") ?? "";
  const data = await loadProgramProgress(createAdminClient(), code, { batchId: p.get("batch") || undefined, semester: Number(p.get("semester")) || undefined });
  if (!data) return NextResponse.json({ error: "unknown programme" }, { status: 404 });
  const head = ["enrolment_id", "name", "email", "batch", "semester", "status", "semester_completion_pct", "programme_completion_pct", "items_done", "items_total", "quiz_avg_pct", "attendance_pct", "cgpa", "risk", "last_login"];
  const lines = [head.join(",")].concat(data.learners.map((l) => [l.enrolmentId, l.name, l.email, l.batch, l.semester, l.status, l.semesterCompletion, l.overallCompletion, l.doneItems, l.totalItems, l.quizAvg, l.attendance, l.cgpa, l.risk, l.lastLogin].map(csv).join(",")));
  await logActivity("admin.analytics.export", "program", data.program.id, { rows: data.learners.length });
  return new NextResponse(lines.join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="learner-progress-${data.program.code}.csv"` } });
}
