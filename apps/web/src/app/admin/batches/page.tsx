import Link from "next/link";
import { Building2, Users, CalendarDays, PlayCircle, CheckCircle2, Clock } from "lucide-react";
import { PageHeader, StatCard, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/utils";
import { adminCtx, sp, type SP } from "../_components/p1-lib";
import { ProgramSwitcher } from "../_components/p1-program-switcher";
import { BatchDialog, BatchRowActions } from "./batch-dialogs";

export const dynamic = "force-dynamic";

export default async function BatchesPage({ searchParams }: PageProps<"/admin/batches">) {
  const params = (await searchParams) as SP;
  const program = sp(params, "program");
  const { db } = await adminCtx();
  const [{ data: programs }, batchesRes, { data: enrolments }] = await Promise.all([
    db.from("programs").select("id, code, name").order("code"),
    program ? db.from("batches").select("*, programs(code, name)").eq("program_id", program).order("start_date", { ascending: false }) : db.from("batches").select("*, programs(code, name)").order("start_date", { ascending: false }).limit(200),
    db.from("enrolments").select("batch_id"),
  ]);
  const batches = batchesRes.data ?? [];
  const countFor = (id: string) => (enrolments ?? []).filter((e) => e.batch_id === id).length;
  const programOpts = (programs ?? []).map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` }));
  const selectedProgram = (programs ?? []).find((p) => p.id === program);

  return (
    <div>
      <PageHeader title="Batches" subtitle="Intakes per program: dates, semester blocks, exam windows, academic calendar and groups." icon={Building2} image="/brand/ssu-iconic-building-wide.webp"
        actions={<BatchDialog programs={programOpts} defaultProgramId={program || undefined} />} />
      <ProgramSwitcher programs={programOpts} selected={{ program }} />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Upcoming" value={batches.filter((b) => b.status === "upcoming").length} icon={Clock} tone="gold" />
        <StatCard label="Running" value={batches.filter((b) => b.status === "running").length} icon={PlayCircle} tone="green" />
        <StatCard label="Completed" value={batches.filter((b) => b.status === "completed").length} icon={CheckCircle2} tone="muted" />
      </div>

      {batches.length === 0 ? (
        <EmptyState icon={Building2} title={selectedProgram ? `No batches for ${selectedProgram.code}` : "No batches yet"} description="Create an intake; semester blocks are generated from the program's semesters." action={<BatchDialog programs={programOpts} defaultProgramId={program || undefined} />} />
      ) : (
        <Table>
          <THead><TR>{!program ? <TH>Program</TH> : null}<TH>Intake</TH><TH>Start</TH><TH>End</TH><TH>Status</TH><TH>Students</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {batches.map((b) => (
              <TR key={b.id}>
                {!program ? <TD className="font-semibold">{b.programs?.code}</TD> : null}
                <TD><Link href={`/admin/batches/${b.id}`} className="font-semibold text-primary hover:underline">{b.intake_label}</Link></TD>
                <TD className="text-xs">{fmtDate(b.start_date)}</TD>
                <TD className="text-xs">{fmtDate(b.end_date)}</TD>
                <TD><StatusBadge status={b.status} /></TD>
                <TD><Link href={`/admin/students?program=${b.program_id}&batch=${b.id}`} className="inline-flex items-center gap-1 text-sm hover:underline"><Users className="h-3.5 w-3.5" /> {countFor(b.id)}</Link></TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-1">
                    <Link href={`/admin/timetable?program=${b.program_id}&batch=${b.id}`} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-primary"><CalendarDays className="h-3.5 w-3.5" /> Timetable</Link>
                    <BatchRowActions batch={{ id: b.id, programId: b.program_id, intake_label: b.intake_label, start_date: b.start_date, end_date: b.end_date, status: b.status }} programs={programOpts} />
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
