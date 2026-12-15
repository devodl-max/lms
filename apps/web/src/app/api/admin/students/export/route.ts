import { NextResponse, type NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser, createAdminClient } from "@/lib/supabase/server";
import { hasRole, logActivity } from "@/lib/auth";
import { toCsv } from "@/app/admin/_components/p1-lib";

export const dynamic = "force-dynamic";

/** Exports the students (enrolments) list as CSV or XLSX, honouring the same filters as /admin/students. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!hasRole(user, ["admin", "super_admin"])) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const db = createAdminClient();
  const u = req.nextUrl.searchParams;
  const format = u.get("format") === "xlsx" ? "xlsx" : "csv";

  let query = db.from("enrolments").select("enrolment_id, current_semester, status, credits_earned, cgpa, workspace_email, created_at, student_id, profiles!enrolments_student_id_fkey(full_name, email, mobile, gender, category, dob, last_login_at), programs(code, name), batches(intake_label)").order("created_at", { ascending: false }).limit(5000);
  const status = u.get("status"); const program = u.get("program"); const batch = u.get("batch"); const semester = u.get("semester"); const q = (u.get("q") ?? "").trim();
  if (status) query = query.eq("status", status as never);
  if (program) query = query.eq("program_id", program);
  if (batch) query = query.eq("batch_id", batch);
  if (semester) query = query.eq("current_semester", Number(semester));
  if (q) query = query.ilike("enrolment_id", `%${q}%`);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const studentIds = (data ?? []).map((r) => r.student_id);
  const { data: mentors } = studentIds.length ? await db.from("mentor_assignments").select("student_id, mentor:mentor_id(full_name)").in("student_id", studentIds).eq("active", true) : { data: [] };
  const mentorBy = new Map<string, string>();
  ((mentors ?? []) as unknown as { student_id: string; mentor: { full_name: string } | null }[]).forEach((m) => mentorBy.set(m.student_id, m.mentor?.full_name ?? ""));

  const headers = ["enrolment_id", "name", "email", "mobile", "program", "program_name", "batch", "semester", "status", "mentor", "credits_earned", "cgpa", "workspace_email", "gender", "category", "dob", "last_login", "enrolled_on"];
  const rows = (data ?? []).map((r) => [r.enrolment_id, r.profiles?.full_name, r.profiles?.email, r.profiles?.mobile, r.programs?.code, r.programs?.name, r.batches?.intake_label, r.current_semester, r.status, mentorBy.get(r.student_id) ?? "", r.credits_earned, r.cgpa ?? "", r.workspace_email ?? "", r.profiles?.gender ?? "", r.profiles?.category ?? "", r.profiles?.dob ?? "", r.profiles?.last_login_at ?? "", r.created_at]);
  await logActivity("admin.students.export", "enrolment", undefined, { format, count: rows.length });

  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "xlsx") {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="students-${stamp}.xlsx"` } });
  }
  return new NextResponse(toCsv(headers, rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="students-${stamp}.csv"` } });
}
