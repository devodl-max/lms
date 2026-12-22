import { CalendarDays } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent } from "@/components/ui/card";
import { fmtTime, istDayKey } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { CalendarGrid, type CalEvent } from "../_components/calendar-grid";

/** Academic calendar: holidays, semester dates, exam windows, live classes, quizzes, mentor sessions and deadlines in one month grid. */
export default async function CalendarPage() {
  const { enrolment } = await getStudentContext();
  if (!enrolment) {
    return (
      <div>
        <PageHeader title="Academic calendar" icon={CalendarDays} image="/brand/ssu-iconic-building-wide.webp" />
        <EmptyState icon={CalendarDays} title="No enrolment yet" description="Your calendar appears once you are enrolled in a batch." />
      </div>
    );
  }
  const supabase = await createClient();
  const from = new Date(); from.setMonth(from.getMonth() - 2);
  const to = new Date(); to.setMonth(to.getMonth() + 6);

  const [{ data: cal }, { data: bss }, { data: subjects }] = await Promise.all([
    supabase.from("academic_calendar").select("id, title, event_type, date, end_date").or(`batch_id.eq.${enrolment.batch_id},program_id.eq.${enrolment.program_id},and(batch_id.is.null,program_id.is.null)`).gte("date", from.toISOString().slice(0, 10)).lte("date", to.toISOString().slice(0, 10)),
    supabase.from("batch_semesters").select("id").eq("batch_id", enrolment.batch_id),
    supabase.from("subjects").select("id, code").eq("program_id", enrolment.program_id),
  ]);
  const bsIds = (bss ?? []).map((b) => b.id);
  const subjectIds = (subjects ?? []).map((s) => s.id);
  const code = new Map((subjects ?? []).map((s) => [s.id, s.code] as const));

  const [{ data: sessions }, { data: assignments }, { data: schedules }, { data: quizzes }] = await Promise.all([
    bsIds.length ? supabase.from("sessions").select("id, title, subject_id, starts_at, status").in("batch_semester_id", bsIds).gte("starts_at", from.toISOString()).lte("starts_at", to.toISOString()).neq("status", "cancelled").limit(1000) : Promise.resolve({ data: [] as { id: string; title: string | null; subject_id: string; starts_at: string; status: string }[] }),
    subjectIds.length ? supabase.from("assignments").select("id, title, subject_id, due_at").in("subject_id", subjectIds).not("due_at", "is", null).gte("due_at", from.toISOString()) : Promise.resolve({ data: [] as { id: string; title: string; subject_id: string; due_at: string | null }[] }),
    bsIds.length ? supabase.from("exam_schedules").select("id, name, registration_open, registration_close").in("batch_semester_id", bsIds) : Promise.resolve({ data: [] as { id: string; name: string; registration_open: string | null; registration_close: string | null }[] }),
    subjectIds.length ? supabase.from("quizzes").select("id, title, subject_id, due_at").in("subject_id", subjectIds).eq("published", true).not("due_at", "is", null).gte("due_at", from.toISOString()) : Promise.resolve({ data: [] as { id: string; title: string; subject_id: string | null; due_at: string | null }[] }),
  ]);
  const scheduleIds = (schedules ?? []).map((s) => s.id);
  const { data: exams } = scheduleIds.length
    ? await supabase.from("exams").select("id, subject_id, starts_at").in("exam_schedule_id", scheduleIds)
    : { data: [] as { id: string; subject_id: string; starts_at: string }[] };

  const typeMap: Record<string, string> = { semester_start: "semester", semester_end: "semester", mentor_session: "event" };
  const events: CalEvent[] = [
    ...(cal ?? []).map((e) => ({ id: "cal-" + e.id, title: e.title, date: e.date, end_date: e.end_date, type: typeMap[e.event_type] ?? e.event_type })),
    ...(sessions ?? []).map((s) => ({ id: "s-" + s.id, title: `${code.get(s.subject_id) ?? ""} ${s.title ?? "Live class"}`.trim(), date: istDayKey(s.starts_at), type: "class", time: fmtTime(s.starts_at), href: "/student/classes" })),
    ...(assignments ?? []).filter((a) => a.due_at).map((a) => ({ id: "a-" + a.id, title: `${code.get(a.subject_id) ?? ""} ${a.title}`.trim(), date: istDayKey(a.due_at!), type: "assignment", time: fmtTime(a.due_at), href: `/student/assignments/${a.id}` })),
    ...(quizzes ?? []).filter((q) => q.due_at).map((q) => ({ id: "q-" + q.id, title: `Quiz: ${code.get(q.subject_id ?? "") ?? ""} ${q.title}`.trim(), date: istDayKey(q.due_at!), type: "deadline", time: fmtTime(q.due_at), href: `/student/quizzes/${q.id}` })),
    ...(schedules ?? []).filter((x) => x.registration_close).map((x) => ({ id: "r-" + x.id, title: `Exam registration closes: ${x.name}`, date: istDayKey(x.registration_close!), type: "deadline", href: "/student/exams" })),
    ...(exams ?? []).map((x) => ({ id: "x-" + x.id, title: `Exam: ${code.get(x.subject_id) ?? "Subject"}`, date: istDayKey(x.starts_at), type: "exam", time: fmtTime(x.starts_at), href: "/student/exams" })),
  ];

  return (
    <div>
      <PageHeader title="Academic calendar" subtitle={`${enrolment.program?.code ?? ""} · ${enrolment.batch?.intake_label ?? ""} · Semester ${enrolment.current_semester}`} icon={CalendarDays} image="/brand/ssu-iconic-building-wide.webp" />
      <Card>
        <CardContent className="pt-5">
          <CalendarGrid events={events} />
        </CardContent>
      </Card>
    </div>
  );
}
