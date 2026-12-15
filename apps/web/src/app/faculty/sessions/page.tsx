import { Video, CalendarClock, CheckCircle2, Mic } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { mySubjects, requireFaculty } from "@/lib/faculty/guard";
import { PageHeader, StatCard } from "@/components/ui/blocks";
import { SessionsTable, type SessionRow } from "./sessions-table";

export default async function SessionsPage({ searchParams }: PageProps<"/faculty/sessions">) {
  const sp = await searchParams;
  const user = await requireFaculty();
  const rows = await mySubjects();
  const supabase = await createClient();
  const { data: sessions } = await supabase.from("sessions").select("id, title, starts_at, ends_at, provider, join_url, recording_url, status, audio_only, is_guest_session, guest_name, teams_meeting_id, attendance_synced_at, subject_id, batch_semester_id, subject:subjects(code, name), batch_semester:batch_semesters(batch:batches(intake_label), semester:semesters(number))").eq("faculty_id", user.id).order("starts_at", { ascending: false }).limit(500);
  const list: SessionRow[] = (sessions ?? []).map((s) => ({ id: s.id, title: s.title, starts_at: s.starts_at, ends_at: s.ends_at, provider: s.provider, join_url: s.join_url, recording_url: s.recording_url, status: s.status, audio_only: s.audio_only, is_guest_session: s.is_guest_session, guest_name: s.guest_name, has_meeting: !!s.teams_meeting_id, attendance_synced_at: s.attendance_synced_at, subject_id: s.subject_id, subject: `${s.subject?.code ?? ""} · ${s.subject?.name ?? ""}`, batch: `${s.batch_semester?.batch?.intake_label ?? ""} · Sem ${s.batch_semester?.semester?.number ?? ""}` }));
  // Batch semesters for guest-session creation (subject's program batches assigned to me)
  const batchIds = [...new Set(rows.map((r) => r.batch_id).filter((b): b is string => !!b))];
  const { data: bsRows } = batchIds.length ? await supabase.from("batch_semesters").select("id, batch_id, start_date, end_date, batch:batches(intake_label, program_id), semester:semesters(number)").in("batch_id", batchIds).order("start_date", { ascending: false }) : { data: [] as never[] };
  const batchSemesters = (bsRows ?? []).map((b) => ({ id: b.id, batch_id: b.batch_id, program_id: b.batch?.program_id ?? "", label: `${b.batch?.intake_label ?? ""} · Sem ${b.semester?.number ?? ""} (${b.start_date} → ${b.end_date})` }));
  const subjects = [...new Map(rows.map((r) => [r.subject.id, { id: r.subject.id, code: r.subject.code, name: r.subject.name, program_id: r.subject.program_id }])).values()];
  const now = Date.now();

  return (
    <div>
      <PageHeader title="Class Sessions" subtitle="Join as co-organiser, replace links, mark attendance, attach recordings and host guest expert webinars." icon={Video} image="/brand/ssu-iconic-building-wide.webp" crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Sessions" }]} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Upcoming" value={list.filter((s) => new Date(s.ends_at).getTime() >= now && s.status !== "cancelled").length} icon={CalendarClock} />
        <StatCard label="Completed" value={list.filter((s) => s.status === "completed").length} icon={CheckCircle2} tone="green" />
        <StatCard label="With recording" value={list.filter((s) => s.recording_url).length} icon={Video} tone="gold" />
        <StatCard label="Audio-only" value={list.filter((s) => s.audio_only).length} icon={Mic} tone="muted" />
      </div>
      <SessionsTable rows={list} subjects={subjects} batchSemesters={batchSemesters} initialTab={typeof sp.tab === "string" ? sp.tab : "upcoming"} />
    </div>
  );
}
