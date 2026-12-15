import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, Users, CalendarDays, Video, ListOrdered, Plus, Trash2, UsersRound, ArrowRightCircle, CheckCircle2, UserPlus, UserMinus } from "lucide-react";
import { PageHeader, StatCard, EmptyState, Section, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/utils";
import { adminCtx, sp, type SP } from "../../_components/p1-lib";
import { ActionDialog, ActionButton } from "../../_components/p1-action-dialog";
import { Pill } from "../../_components/p1-ui";
import { saveBatchSemesters, addCalendarEvent, deleteCalendarEvent, promoteBatchStatus, createGroup, deleteGroup, addGroupMembers, removeGroupMember } from "../actions";
import { BatchDialog } from "../batch-dialogs";

export const dynamic = "force-dynamic";

const EVENT_TYPES = ["holiday", "exam", "deadline", "event", "semester_start", "semester_end"].map((v) => ({ value: v, label: v.replace("_", " ") }));
const GROUP_TYPES = ["tutorial", "project", "mentor", "community", "breakout"].map((v) => ({ value: v, label: v }));

export default async function BatchPage({ params, searchParams }: PageProps<"/admin/batches/[batchId]">) {
  const { batchId } = await params;
  const q = (await searchParams) as SP;
  const saved = sp(q, "saved") === "1";
  const error = sp(q, "error");
  const { db } = await adminCtx();
  const { data: batch } = await db.from("batches").select("*, programs(id, code, name, duration_semesters)").eq("id", batchId).maybeSingle();
  if (!batch) notFound();

  const [{ data: bs }, { data: events }, { data: groups }, { data: students }, { data: subjects }, { data: programs }, sessionsCount] = await Promise.all([
    db.from("batch_semesters").select("*, semesters(number, credits_required)").eq("batch_id", batchId),
    db.from("academic_calendar").select("*").or(`batch_id.eq.${batchId},program_id.eq.${batch.program_id},and(batch_id.is.null,program_id.is.null)`).order("date"),
    db.from("groups").select("*, group_members(user_id, profiles(full_name))").eq("batch_id", batchId).order("created_at"),
    db.from("enrolments").select("id, student_id, enrolment_id, status, profiles!enrolments_student_id_fkey(full_name)").eq("batch_id", batchId).order("enrolment_id"),
    db.from("subjects").select("id, code, name").eq("program_id", batch.program_id).order("code"),
    db.from("programs").select("id, code, name").order("code"),
    db.from("batch_semesters").select("id").eq("batch_id", batchId).then(async (r) => { const ids = (r.data ?? []).map((x) => x.id); if (!ids.length) return 0; const { count } = await db.from("sessions").select("id", { count: "exact", head: true }).in("batch_semester_id", ids); return count ?? 0; }),
  ]);
  const semesters = [...(bs ?? [])].sort((a, b) => (a.semesters?.number ?? 0) - (b.semesters?.number ?? 0));
  const studentList = students ?? [];
  const nextStatus = batch.status === "upcoming" ? "running" : batch.status === "running" ? "completed" : null;
  const scopeOf = (e: { batch_id: string | null; program_id: string | null }) => (e.batch_id ? "batch" : e.program_id ? "program" : "global");

  return (
    <div>
      <PageHeader title={`${batch.programs?.code} · ${batch.intake_label}`} subtitle={`${batch.programs?.name} · ${fmtDate(batch.start_date)} – ${fmtDate(batch.end_date)}`} icon={Building2}
        crumbs={[{ label: "Batches", href: `/admin/batches?program=${batch.program_id}` }, { label: batch.intake_label }]}
        actions={
          <>
            <StatusBadge status={batch.status} className="bg-white/90 text-sm" />
            <BatchDialog programs={(programs ?? []).map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` }))} batch={{ id: batch.id, programId: batch.program_id, intake_label: batch.intake_label, start_date: batch.start_date, end_date: batch.end_date, status: batch.status }} />
            {nextStatus ? <ActionDialog label={`Promote to ${nextStatus}`} icon={ArrowRightCircle} variant="gold" size="sm" title={`Mark batch as ${nextStatus}?`} description={nextStatus === "running" ? "All ENROLLED students become ACTIVE and are notified." : "Marks the intake as completed."} confirmLabel="Promote" action={async () => { "use server"; return promoteBatchStatus({ id: batch.id }); }} /> : null}
          </>
        } />

      {saved ? <p className="mb-3 flex items-center gap-2 rounded-lg bg-green/10 p-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Saved.</p> : null}
      {error ? <p className="mb-3 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{error}</p> : null}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Students" value={studentList.length} icon={Users} href={`/admin/students?program=${batch.program_id}&batch=${batch.id}`} tone="green" />
        <StatCard label="Semester blocks" value={semesters.length} icon={ListOrdered} hint={`of ${batch.programs?.duration_semesters}`} />
        <StatCard label="Sessions" value={sessionsCount} icon={Video} href={`/admin/timetable?program=${batch.program_id}&batch=${batch.id}`} />
        <StatCard label="Calendar events" value={(events ?? []).length} icon={CalendarDays} tone="gold" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><ListOrdered className="h-5 w-5 text-primary" /> Batch semesters</CardTitle><CardDescription>Dates drive session generation; exam windows drive exam schedules and hall tickets.</CardDescription></CardHeader>
            <CardContent>
              {semesters.length === 0 ? <EmptyState icon={ListOrdered} title="No semester blocks" description="Edit the batch to regenerate semester blocks." className="py-6" /> : (
                <form action={saveBatchSemesters}>
                  <input type="hidden" name="batch_id" value={batch.id} />
                  <Table>
                    <THead><TR><TH>Sem</TH><TH>Start</TH><TH>End</TH><TH>Exam window</TH><TH>Results</TH></TR></THead>
                    <TBody>
                      {semesters.map((s) => (
                        <TR key={s.id}>
                          <TD><input type="hidden" name="bs_id" value={s.id} /><b>{s.semesters?.number}</b> <span className="text-xs text-muted-foreground">{s.semesters?.credits_required} cr</span></TD>
                          <TD><Input type="date" name="start_date" defaultValue={s.start_date} className="h-9 w-40" aria-label={`Semester ${s.semesters?.number} start`} required /></TD>
                          <TD><Input type="date" name="end_date" defaultValue={s.end_date} className="h-9 w-40" aria-label={`Semester ${s.semesters?.number} end`} required /></TD>
                          <TD><div className="flex items-center gap-1"><Input type="date" name="exam_window_start" defaultValue={s.exam_window_start ?? ""} className="h-9 w-36" aria-label="Exam window start" /><span className="text-xs">→</span><Input type="date" name="exam_window_end" defaultValue={s.exam_window_end ?? ""} className="h-9 w-36" aria-label="Exam window end" /></div></TD>
                          <TD className="text-xs">{s.results_published_at ? <Pill tone="green">published</Pill> : <Pill tone="muted">pending</Pill>}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                  <Button type="submit" variant="gold" className="mt-3">Save semester dates</Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Section title="Academic calendar" description="Holidays skip session generation and cancel already-scheduled classes. Program-wide and global events are shown too."
            actions={<ActionDialog label="Add event" icon={Plus} variant="gold" size="sm" title="Add calendar event"
              fields={[{ name: "scope", label: "Scope", type: "select", options: [{ value: "batch", label: `This batch (${batch.intake_label})` }, { value: "program", label: `Whole program (${batch.programs?.code})` }, { value: "global", label: "All programs" }] }, { name: "event_type", label: "Type", type: "select", options: EVENT_TYPES }, { name: "title", label: "Title", required: true }, { name: "date", label: "Date", type: "date", required: true }, { name: "end_date", label: "End date (optional)", type: "date" }, { name: "notify_before_days", label: "Notify days before", type: "number", defaultValue: 1 }]}
              confirmLabel="Add" action={async (v: Record<string, string>) => { "use server"; return addCalendarEvent({ batchId: batch.id, programId: batch.program_id, scope: v.scope as "batch" | "program" | "global", event_type: v.event_type as "holiday", title: v.title, date: v.date, end_date: v.end_date, notify_before_days: Number(v.notify_before_days) }); }} />}>
            {(events ?? []).length === 0 ? <EmptyState icon={CalendarDays} title="No events yet" description="Add holidays, exam dates and deadlines." /> : (
              <Table>
                <THead><TR><TH>Date</TH><TH>Type</TH><TH>Title</TH><TH>Scope</TH><TH>Notify</TH><TH /></TR></THead>
                <TBody>
                  {(events ?? []).map((e) => (
                    <TR key={e.id}>
                      <TD className="whitespace-nowrap text-xs">{fmtDate(e.date)}{e.end_date ? ` – ${fmtDate(e.end_date)}` : ""}</TD>
                      <TD><Badge variant={e.event_type === "holiday" ? "destructive" : e.event_type === "exam" ? "gold" : "secondary"}>{e.event_type.replace("_", " ")}</Badge></TD>
                      <TD className="font-medium">{e.title}</TD>
                      <TD><Pill tone={scopeOf(e) === "batch" ? "maroon" : "muted"}>{scopeOf(e)}</Pill></TD>
                      <TD className="text-xs">{e.notify_before_days}d before</TD>
                      <TD className="text-right"><ActionButton label="" icon={Trash2} variant="ghost" size="icon-sm" action={async () => { "use server"; return deleteCalendarEvent({ id: e.id, batchId: batch.id }); }} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Section>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between"><div><CardTitle className="flex items-center gap-2 text-base"><UsersRound className="h-4 w-4" /> Groups</CardTitle><CardDescription>Tutorial, project and mentor groups.</CardDescription></div>
              <ActionDialog label="New" icon={Plus} variant="outline" size="sm" title="Create group" fields={[{ name: "name", label: "Name", required: true }, { name: "type", label: "Type", type: "select", options: GROUP_TYPES }, { name: "subjectId", label: "Subject (optional)", type: "select", options: [{ value: "", label: "—" }, ...(subjects ?? []).map((s) => ({ value: s.id, label: `${s.code} ${s.name}` }))] }]} confirmLabel="Create" action={async (v: Record<string, string>) => { "use server"; return createGroup({ batchId: batch.id, name: v.name, type: v.type as "tutorial", subjectId: v.subjectId }); }} />
            </CardHeader>
            <CardContent className="space-y-3">
              {(groups ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No groups yet.</p> : (groups ?? []).map((g) => {
                const members = (g.group_members ?? []) as { user_id: string; profiles: { full_name: string } | null }[];
                return (
                  <div key={g.id} className="rounded-lg border p-2">
                    <div className="flex items-center gap-2">
                      <Badge variant={g.type === "batch" ? "default" : "secondary"}>{g.type}</Badge>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{g.name}</span>
                      <span className="text-xs text-muted-foreground">{members.length}</span>
                      <ActionDialog label="" icon={UserPlus} variant="ghost" size="icon-sm" title={`Add members to ${g.name}`} fields={[{ name: "studentId", label: "Student", type: "select", options: [{ value: "", label: "— all batch students —" }, ...studentList.map((s) => ({ value: s.student_id, label: `${s.enrolment_id} · ${s.profiles?.full_name ?? ""}` }))] }]} confirmLabel="Add" action={async (v: Record<string, string>) => { "use server"; return addGroupMembers({ groupId: g.id, batchId: batch.id, studentId: v.studentId || undefined, all: !v.studentId }); }} />
                      {g.type !== "batch" ? <ActionDialog label="" icon={Trash2} variant="ghost" size="icon-sm" title={`Delete ${g.name}?`} confirmLabel="Delete" action={async () => { "use server"; return deleteGroup({ id: g.id, batchId: batch.id }); }} /> : null}
                    </div>
                    {members.length ? (
                      <ul className="mt-1 flex flex-wrap gap-1">
                        {members.slice(0, 12).map((m) => <li key={m.user_id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">{m.profiles?.full_name ?? m.user_id.slice(0, 6)}<ActionButton label="" icon={UserMinus} variant="ghost" size="icon-sm" className="h-5 w-5" action={async () => { "use server"; return removeGroupMember({ groupId: g.id, userId: m.user_id, batchId: batch.id }); }} /></li>)}
                        {members.length > 12 ? <li className="text-xs text-muted-foreground">+{members.length - 12} more</li> : null}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" /> Students</CardTitle></CardHeader>
            <CardContent>
              {studentList.length === 0 ? <p className="text-sm text-muted-foreground">No students yet. Shortlist applicants or <Link href="/admin/students/import" className="text-primary underline">bulk import</Link>.</p> : (
                <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">
                  {studentList.map((s) => <li key={s.id} className="flex items-center justify-between gap-2"><Link href={`/admin/students/${s.id}`} className="truncate hover:underline"><span className="font-mono text-xs">{s.enrolment_id}</span> {s.profiles?.full_name}</Link><StatusBadge status={s.status} /></li>)}
                </ul>
              )}
              <Button asChild variant="outline" size="sm" className="mt-3"><Link href={`/admin/students?program=${batch.program_id}&batch=${batch.id}`}>Open in students list</Link></Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
