import Link from "next/link";
import { FileText, Plus, Trash2, CalendarRange, Users, ClipboardList } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx } from "../_components/p2-lib";
import { loadPicker } from "../_components/p2-picker-data";
import { BatchSemesterPicker } from "../_components/p2-pickers";
import { ActionButton, ActionDialog } from "../_components/p2-client";
import { createSchedule, deleteSchedule } from "./actions";

export default async function ExamsPage({ searchParams }: PageProps<"/admin/exams">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const picker = await loadPicker(admin, sp);

  type Row = { id: string; name: string; type: string; registration_open: string | null; registration_close: string | null; created_at: string; exams: number; registrations: number; bsLabel: string };
  let rows: Row[] = [];
  if (picker.bs) {
    const { data: schedules } = await admin.from("exam_schedules").select("*").eq("batch_semester_id", picker.bs).order("created_at", { ascending: false });
    const ids = (schedules ?? []).map((s) => s.id);
    const { data: exams } = ids.length ? await admin.from("exams").select("id, exam_schedule_id").in("exam_schedule_id", ids) : { data: [] };
    const examIds = (exams ?? []).map((e) => e.id);
    const { data: regs } = examIds.length ? await admin.from("exam_registrations").select("exam_id").in("exam_id", examIds) : { data: [] };
    rows = (schedules ?? []).map((s) => {
      const ex = (exams ?? []).filter((e) => e.exam_schedule_id === s.id).map((e) => e.id);
      return { ...s, exams: ex.length, registrations: (regs ?? []).filter((r) => ex.includes(r.exam_id)).length, bsLabel: `Sem ${picker.bsRow?.number ?? ""}` };
    });
  } else if (picker.batch || picker.program) {
    // Overview across the chosen program/batch
    let q = admin.from("batch_semesters").select("id, batch_id, batches!inner(program_id, intake_label), semesters(number)");
    q = picker.batch ? q.eq("batch_id", picker.batch) : q.eq("batches.program_id", picker.program);
    const { data: bss } = await q;
    const bsIds = (bss ?? []).map((b) => b.id);
    const { data: schedules } = bsIds.length ? await admin.from("exam_schedules").select("*").in("batch_semester_id", bsIds).order("created_at", { ascending: false }).limit(100) : { data: [] };
    const ids = (schedules ?? []).map((s) => s.id);
    const { data: exams } = ids.length ? await admin.from("exams").select("id, exam_schedule_id").in("exam_schedule_id", ids) : { data: [] };
    rows = (schedules ?? []).map((s) => {
      const b = (bss ?? []).find((x) => x.id === s.batch_semester_id);
      const bRel = b?.batches as unknown as { intake_label: string } | null;
      const sRel = b?.semesters as unknown as { number: number } | null;
      return { ...s, exams: (exams ?? []).filter((e) => e.exam_schedule_id === s.id).length, registrations: 0, bsLabel: `${bRel?.intake_label ?? ""} · Sem ${sRel?.number ?? ""}` };
    });
  }

  const totalExams = rows.reduce((a, r) => a + r.exams, 0);
  const totalRegs = rows.reduce((a, r) => a + r.registrations, 0);

  return (
    <div>
      <PageHeader title="Exam Management" subtitle="Schedules, exams, paper sets, proctoring, evaluators and moderation per batch-semester." icon={FileText} image="/brand/ssu-iconic-building-wide.webp"
        actions={picker.bs ? (
          <ActionDialog title="New exam schedule" description={`${picker.bsRow?.program_code} · ${picker.bsRow?.batch_label} · Semester ${picker.bsRow?.number}`} trigger={<Button variant="gold"><Plus /> New schedule</Button>} action={createSchedule} submitLabel="Create">
            <input type="hidden" name="bs" value={picker.bs} />
            <Field label="Name" required><Input name="name" placeholder={`Term-End Examination Sem ${picker.bsRow?.number ?? ""}`} required /></Field>
            <Field label="Type" required>
              <Select name="type" defaultValue="term_end"><option value="term_end">Term-end</option><option value="backlog">Backlog</option><option value="supplementary">Supplementary</option></Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Registration opens"><Input type="datetime-local" name="registration_open" /></Field>
              <Field label="Registration closes"><Input type="datetime-local" name="registration_close" /></Field>
            </div>
          </ActionDialog>
        ) : null}
      />
      <BatchSemesterPicker programs={picker.programs} batches={picker.batches} semesters={picker.semesters} value={{ program: picker.program, batch: picker.batch, bs: picker.bs }} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Schedules" value={rows.length} icon={CalendarRange} />
        <StatCard label="Exams" value={totalExams} icon={ClipboardList} tone="gold" />
        <StatCard label="Registrations" value={totalRegs} icon={Users} tone="green" hint={picker.bs ? undefined : "select a semester"} />
      </div>
      {!picker.program ? (
        <EmptyState icon={FileText} title="Pick a program, batch and semester" description="Exam schedules belong to a batch-semester. Choose one above to list or create schedules." />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarRange} title="No exam schedules yet" description={picker.bs ? "Create the term-end schedule for this semester, then add one exam per subject." : "Select a semester to create a schedule."} />
      ) : (
        <Table>
          <THead><TR><TH>Schedule</TH><TH>Type</TH><TH>Semester</TH><TH>Registration window</TH><TH>Exams</TH><TH>Registered</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD><Link className="font-medium text-primary hover:underline" href={`/admin/exams/${r.id}`}>{r.name}</Link></TD>
                <TD><StatusBadge status={r.type} /></TD>
                <TD>{r.bsLabel}</TD>
                <TD className="text-xs">{r.registration_open ? fmtDateTime(r.registration_open) : "—"} → {r.registration_close ? fmtDateTime(r.registration_close) : "—"}</TD>
                <TD>{r.exams}</TD>
                <TD>{r.registrations}</TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button asChild size="sm" variant="outline"><Link href={`/admin/exams/${r.id}`}>Manage</Link></Button>
                    <ActionButton size="icon-sm" variant="ghost" aria-label="Delete schedule" confirm="Delete this schedule and its exams?" action={deleteSchedule.bind(null, r.id)} icon={Trash2} />
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
