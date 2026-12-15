import { notFound } from "next/navigation";
import { ClipboardCheck, Users, CheckCircle2, Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireFaculty } from "@/lib/faculty/guard";
import { PageHeader, StatCard } from "@/components/ui/blocks";
import { fmtDateTime } from "@/lib/utils";
import { AttendanceForm, type AttendanceRow } from "./attendance-form";

export default async function AttendancePage({ params }: PageProps<"/faculty/sessions/[sessionId]/attendance">) {
  const { sessionId } = await params;
  const user = await requireFaculty();
  const supabase = await createClient();
  const { data: s } = await supabase.from("sessions").select("id, title, starts_at, ends_at, teams_meeting_id, attendance_synced_at, subject:subjects(code, name), batch_semester:batch_semesters(batch_id, batch:batches(intake_label))").eq("id", sessionId).maybeSingle();
  if (!s || !s.batch_semester) notFound();
  const { data: owner } = await supabase.from("sessions").select("faculty_id").eq("id", sessionId).maybeSingle();
  if (owner?.faculty_id !== user.id && !user.roles.includes("super_admin")) notFound();
  const [{ data: enrol }, { data: att }] = await Promise.all([
    supabase.from("enrolments").select("student_id, enrolment_id, student:profiles(full_name, email)").eq("batch_id", s.batch_semester.batch_id).not("status", "in", "(WITHDRAWN,SUSPENDED)").limit(2000),
    supabase.from("attendance").select("student_id, present, duration_minutes, source, joined_at").eq("session_id", sessionId),
  ]);
  const byStudent = new Map((att ?? []).map((a) => [a.student_id, a]));
  const durationDefault = Math.max(0, Math.round((new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()) / 60000));
  const rows: AttendanceRow[] = (enrol ?? []).map((e) => { const a = byStudent.get(e.student_id); return { student_id: e.student_id, name: e.student?.full_name ?? "Student", email: e.student?.email ?? "", enrolment_id: e.enrolment_id, present: a ? a.present : false, duration_minutes: a?.duration_minutes ?? 0, source: a?.source ?? null }; }).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      <PageHeader title={`Attendance · ${s.title ?? s.subject?.name ?? ""}`} subtitle={`${s.subject?.code} · ${s.batch_semester.batch?.intake_label ?? ""} · ${fmtDateTime(s.starts_at)}`} icon={ClipboardCheck} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Sessions", href: "/faculty/sessions" }, { label: "Attendance" }]} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Batch students" value={rows.length} icon={Users} />
        <StatCard label="Present" value={rows.filter((r) => r.present).length} icon={CheckCircle2} tone="green" />
        <StatCard label="Last synced" value={<span className="text-base">{s.attendance_synced_at ? fmtDateTime(s.attendance_synced_at) : "never"}</span>} icon={Clock} tone="muted" />
      </div>
      <AttendanceForm sessionId={s.id} rows={rows} durationDefault={durationDefault} hasMeeting={!!s.teams_meeting_id} />
    </div>
  );
}
