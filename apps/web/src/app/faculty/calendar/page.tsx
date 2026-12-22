import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/blocks";
import { Card, CardContent } from "@/components/ui/card";
import { fmtTime, istDayKey } from "@/lib/utils";
import { mySubjects, requireFaculty } from "@/lib/faculty/guard";
import { CalendarGrid, type CalEvent } from "@/app/student/_components/calendar-grid";

export const metadata: Metadata = { title: "My calendar" };
export const dynamic = "force-dynamic";

/** Teacher calendar: own classes, exams and deadlines of their subjects, holidays and university events, task due dates. */
export default async function FacultyCalendarPage() {
  const user = await requireFaculty();
  const rows = await mySubjects();
  const db = createAdminClient();
  const from = new Date(); from.setMonth(from.getMonth() - 2);
  const to = new Date(); to.setMonth(to.getMonth() + 6);
  const subjectIds = [...new Set(rows.map((r) => r.subject.id))];
  const programIds = [...new Set(rows.map((r) => r.subject.program_id))];
  const batchIds = [...new Set(rows.map((r) => r.batch_id).filter((b): b is string => !!b))];
  const code = new Map(rows.map((r) => [r.subject.id, r.subject.code]));
  const none = ["00000000-0000-0000-0000-000000000000"];
  const sids = subjectIds.length ? subjectIds : none;
  const scope = [`and(batch_id.is.null,program_id.is.null)`, ...programIds.map((p) => `program_id.eq.${p}`), ...batchIds.map((b) => `batch_id.eq.${b}`)].join(",");
  const [cal, sessions, exams, assignments, quizzes, tasks] = await Promise.all([
    db.from("academic_calendar").select("id, title, event_type, date, end_date").or(scope).gte("date", from.toISOString().slice(0, 10)).lte("date", to.toISOString().slice(0, 10)).neq("event_type", "mentor_session"),
    db.from("sessions").select("id, title, subject_id, starts_at").eq("faculty_id", user.id).gte("starts_at", from.toISOString()).lte("starts_at", to.toISOString()).neq("status", "cancelled").limit(1000),
    db.from("exams").select("id, subject_id, starts_at").in("subject_id", sids).gte("starts_at", from.toISOString()).lte("starts_at", to.toISOString()),
    db.from("assignments").select("id, title, subject_id, due_at").in("subject_id", sids).not("due_at", "is", null).gte("due_at", from.toISOString()),
    db.from("quizzes").select("id, title, subject_id, due_at").in("subject_id", sids).not("due_at", "is", null).gte("due_at", from.toISOString()),
    db.from("staff_tasks").select("id, title, due_at, status").eq("assignee_id", user.id).neq("status", "done").not("due_at", "is", null),
  ]);
  const typeMap: Record<string, string> = { semester_start: "semester", semester_end: "semester" };
  const events: CalEvent[] = [
    ...(cal.data ?? []).map((e) => ({ id: "cal-" + e.id, title: e.title, date: e.date, end_date: e.end_date, type: typeMap[e.event_type] ?? e.event_type })),
    ...(sessions.data ?? []).map((s) => ({ id: "s-" + s.id, title: `${code.get(s.subject_id) ?? ""} ${s.title ?? "Live class"}`.trim(), date: istDayKey(s.starts_at), type: "class", time: fmtTime(s.starts_at), href: "/faculty/sessions" })),
    ...(exams.data ?? []).map((x) => ({ id: "x-" + x.id, title: `Exam: ${code.get(x.subject_id) ?? ""}`, date: istDayKey(x.starts_at), type: "exam", time: fmtTime(x.starts_at), href: "/faculty/evaluation" })),
    ...(assignments.data ?? []).filter((a) => a.due_at).map((a) => ({ id: "a-" + a.id, title: `${code.get(a.subject_id) ?? ""} ${a.title}`.trim(), date: istDayKey(a.due_at!), type: "assignment", href: "/faculty/assignments" })),
    ...(quizzes.data ?? []).filter((q) => q.due_at).map((q) => ({ id: "q-" + q.id, title: `Quiz: ${q.title}`, date: istDayKey(q.due_at!), type: "deadline", href: `/faculty/quizzes/${q.id}` })),
    ...(tasks.data ?? []).filter((t) => t.due_at).map((t) => ({ id: "t-" + t.id, title: `Task: ${t.title}`, date: istDayKey(t.due_at!), type: "event", href: "/faculty/tasks" })),
  ];
  return (
    <div>
      <PageHeader title="My calendar" subtitle="Classes, exams, quiz and assignment deadlines, tasks and holidays." icon={CalendarDays} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Calendar" }]} />
      <Card><CardContent className="pt-5"><CalendarGrid events={events} /></CardContent></Card>
    </div>
  );
}
