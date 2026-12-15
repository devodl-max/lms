import Link from "next/link";
import { CalendarDays, Video, CheckCircle2, XCircle, Clock, Sun } from "lucide-react";
import { PageHeader, StatCard, EmptyState, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Select, Field } from "@/components/ui/input";
import { fmtDate, istDayKey } from "@/lib/utils";
import { istLocalToIso } from "@/lib/timetable";
import { adminCtx, paging, sp, type SP } from "../_components/p1-lib";
import { ProgramSwitcher } from "../_components/p1-program-switcher";
import { FilterBar, Pagination } from "../_components/p1-ui";
import { WeeklyGrid, type GridSlot } from "./weekly-grid";
import { SessionsTable, type SessionRow } from "./sessions-table";

export const dynamic = "force-dynamic";

export default async function TimetablePage({ searchParams }: PageProps<"/admin/timetable">) {
  const params = (await searchParams) as SP;
  const program = sp(params, "program"), batch = sp(params, "batch"), bs = sp(params, "bs");
  const status = sp(params, "status"), subject = sp(params, "subject"), from = sp(params, "from"), to = sp(params, "to");
  const { page, size, from: rFrom, to: rTo } = paging(params, 50);
  const { db } = await adminCtx();

  const [{ data: programs }, { data: batches }, { data: bsRows }] = await Promise.all([
    db.from("programs").select("id, code, name").order("code"),
    program ? db.from("batches").select("id, intake_label, status").eq("program_id", program).order("start_date", { ascending: false }) : Promise.resolve({ data: [] as { id: string; intake_label: string; status: string }[] }),
    batch ? db.from("batch_semesters").select("id, start_date, end_date, semester_id, semesters(number)").eq("batch_id", batch) : Promise.resolve({ data: [] as { id: string; start_date: string; end_date: string; semester_id: string; semesters: { number: number } | null }[] }),
  ]);
  const semOpts = [...(bsRows ?? [])].sort((a, b) => (a.semesters?.number ?? 0) - (b.semesters?.number ?? 0)).map((s) => ({ id: s.id, label: `Semester ${s.semesters?.number} · ${fmtDate(s.start_date, "d MMM")}–${fmtDate(s.end_date, "d MMM yy")}` }));
  const current = (bsRows ?? []).find((s) => s.id === bs);

  let grid: GridSlot[] = [], subjects: { id: string; code: string; name: string }[] = [], faculty: { id: string; name: string }[] = [], sessions: SessionRow[] = [], total = 0, holidays: { title: string; date: string; end_date: string | null }[] = [];
  const facultyBySubject: Record<string, string[]> = {};
  const stats = { scheduled: 0, completed: 0, cancelled: 0, noLink: 0 };
  if (current) {
    const [{ data: tpl }, { data: subs }, { data: fac }, { data: sf }, { data: hol }] = await Promise.all([
      db.from("timetable_templates").select("weekly_grid").eq("batch_semester_id", current.id).maybeSingle(),
      db.from("subjects").select("id, code, name").eq("semester_id", current.semester_id).order("code"),
      db.from("profiles").select("id, full_name").contains("roles", ["faculty"]).eq("is_active", true).order("full_name"),
      db.from("subject_faculty").select("subject_id, faculty_id").eq("batch_id", batch),
      db.from("academic_calendar").select("title, date, end_date").eq("event_type", "holiday").or(`batch_id.eq.${batch},program_id.eq.${program},and(batch_id.is.null,program_id.is.null)`).gte("date", current.start_date).lte("date", current.end_date).order("date"),
    ]);
    grid = (Array.isArray(tpl?.weekly_grid) ? (tpl!.weekly_grid as unknown as GridSlot[]) : []);
    subjects = subs ?? [];
    faculty = (fac ?? []).map((f) => ({ id: f.id, name: f.full_name }));
    (sf ?? []).forEach((x) => { (facultyBySubject[x.subject_id] ??= []).push(x.faculty_id); });
    holidays = hol ?? [];

    let q = db.from("sessions").select("id, title, starts_at, ends_at, status, provider, join_url, teams_meeting_id, audio_only, faculty_id, subject_id, subjects(code, name), profiles:faculty_id(full_name)", { count: "exact" }).eq("batch_semester_id", current.id);
    if (status) q = q.eq("status", status);
    if (subject) q = q.eq("subject_id", subject);
    // Date filters are IST calendar days.
    if (from) q = q.gte("starts_at", istLocalToIso(from + "T00:00"));
    if (to) q = q.lte("starts_at", istLocalToIso(to + "T23:59:59"));
    const { data: sess, count } = await q.order("starts_at").range(rFrom, rTo);
    total = count ?? 0;
    sessions = (sess ?? []).map((s) => ({ id: s.id, title: s.title, starts_at: s.starts_at, ends_at: s.ends_at, status: s.status, provider: s.provider, join_url: s.join_url, audio_only: s.audio_only, subject: s.subjects ? `${s.subjects.code}` : "—", subject_name: s.subjects?.name ?? "", faculty: (s.profiles as unknown as { full_name: string } | null)?.full_name ?? null, faculty_id: s.faculty_id }));
    const [a, b, c, d] = await Promise.all([
      db.from("sessions").select("id", { count: "exact", head: true }).eq("batch_semester_id", current.id).eq("status", "scheduled"),
      db.from("sessions").select("id", { count: "exact", head: true }).eq("batch_semester_id", current.id).eq("status", "completed"),
      db.from("sessions").select("id", { count: "exact", head: true }).eq("batch_semester_id", current.id).eq("status", "cancelled"),
      db.from("sessions").select("id", { count: "exact", head: true }).eq("batch_semester_id", current.id).eq("status", "scheduled").is("join_url", null),
    ]);
    stats.scheduled = a.count ?? 0; stats.completed = b.count ?? 0; stats.cancelled = c.count ?? 0; stats.noLink = d.count ?? 0;
  }

  const filterParams = { program, batch, bs, status, subject, from, to };
  // Shortcuts to the semesters running today, so the builder is one click away.
  const today = istDayKey(new Date());
  const { data: running } = current ? { data: [] } : await db.from("batch_semesters").select("id, batch_id, semesters(number), batches!inner(intake_label, program_id, programs!inner(code))").lte("start_date", today).gte("end_date", today).limit(12);
  return (
    <div>
      <PageHeader title="Timetable builder" subtitle="Pick a program, batch and semester; lay out the weekly grid; generate live sessions; reschedule in bulk." icon={CalendarDays} />
      <ProgramSwitcher programs={(programs ?? []).map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` }))} batches={(batches ?? []).map((b) => ({ id: b.id, label: `${b.intake_label} (${b.status})` }))} semesters={semOpts} selected={{ program, batch, bs }} allLabel="Select program" />

      {!current ? (
        <>
        {(running ?? []).length ? (
          <div className="mb-4 flex flex-wrap items-center gap-2" data-testid="running-now">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Running now:</span>
            {(running ?? []).map((r) => {
              const b = r.batches as unknown as { intake_label: string; program_id: string; programs: { code: string } };
              return <Link key={r.id} href={`/admin/timetable?program=${b.program_id}&batch=${r.batch_id}&bs=${r.id}`} className="rounded-full border bg-card px-3 py-1 text-sm hover:bg-muted">{b.programs.code} {b.intake_label} · Sem {(r.semesters as unknown as { number: number } | null)?.number}</Link>;
            })}
          </div>
        ) : null}
        <EmptyState icon={CalendarDays} title="Select a program, batch and semester" description={program && batch && semOpts.length === 0 ? "This batch has no semester blocks yet — open the batch and save its semester dates." : "The weekly grid and sessions appear once a semester is selected."} action={program && batch && semOpts.length === 0 ? <Button asChild variant="outline"><Link href={`/admin/batches/${batch}`}>Open batch</Link></Button> : undefined} />
        </>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Scheduled" value={stats.scheduled} icon={Clock} tone="gold" hint={stats.noLink ? `${stats.noLink} without join link` : "all have links"} />
            <StatCard label="Completed" value={stats.completed} icon={CheckCircle2} tone="green" />
            <StatCard label="Cancelled" value={stats.cancelled} icon={XCircle} tone="muted" />
            <StatCard label="Holidays in semester" value={holidays.length} icon={Sun} hint={holidays.slice(0, 2).map((h) => `${fmtDate(h.date, "d MMM")} ${h.title}`).join(" · ") || "none"} />
          </div>

          <Section title="Weekly grid" description={`Semester ${current.semesters?.number}: ${fmtDate(current.start_date)} – ${fmtDate(current.end_date)}. Times are IST. Click a cell to add a class; click a slot to edit.`}>
            {subjects.length === 0 ? <EmptyState icon={Video} title="No subjects in this semester" description="Add subjects in the program's curriculum first." action={<Button asChild variant="outline"><Link href={`/admin/programs/${program}?tab=curriculum`}>Open curriculum</Link></Button>} /> : (
              <WeeklyGrid batchSemesterId={current.id} initial={grid} subjects={subjects} faculty={faculty} facultyBySubject={facultyBySubject} holidays={holidays} />
            )}
          </Section>

          <Section title="Sessions" description="Generated from the grid; holidays are skipped automatically and re-running keeps existing sessions.">
            <FilterBar action="/admin/timetable" hidden={{ program, batch, bs }}>
              <Field label="Status"><Select name="status" defaultValue={status} className="h-9 w-36"><option value="">All</option>{["scheduled", "live", "completed", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
              <Field label="Subject"><Select name="subject" defaultValue={subject} className="h-9 w-44"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</Select></Field>
              <Field label="From"><Input type="date" name="from" defaultValue={from} className="h-9" /></Field>
              <Field label="To"><Input type="date" name="to" defaultValue={to} className="h-9" /></Field>
            </FilterBar>
            {sessions.length === 0 ? <EmptyState icon={Video} title="No sessions yet" description="Save the weekly grid, then click Generate sessions." /> : (
              <>
                <SessionsTable sessions={sessions} batchSemesterId={current.id} faculty={faculty} />
                <Pagination page={page} size={size} total={total} basePath="/admin/timetable" params={filterParams} />
              </>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
