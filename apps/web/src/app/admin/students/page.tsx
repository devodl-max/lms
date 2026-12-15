import Link from "next/link";
import { riskMap } from "@/lib/risk";
import { Users, Upload, Download, FileSpreadsheet, UserCheck, AlertTriangle, PauseCircle } from "lucide-react";
import { PageHeader, StatCard, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Input, Select, Field } from "@/components/ui/input";
import { fmtDateTime, safeSearch } from "@/lib/utils";
import { adminCtx, paging, qs, sp, type SP } from "../_components/p1-lib";
import { FilterBar, Pagination, Pill } from "../_components/p1-ui";

export const dynamic = "force-dynamic";

const STATUSES = ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG", "DEGREE_ELIGIBLE", "GRADUATED", "ALUMNI", "SUSPENDED", "WITHDRAWN"] as const;

export default async function StudentsPage({ searchParams }: PageProps<"/admin/students">) {
  const params = (await searchParams) as SP;
  const { db } = await adminCtx();
  const status = sp(params, "status");
  const program = sp(params, "program");
  const batch = sp(params, "batch");
  const semester = sp(params, "semester");
  const q = safeSearch(sp(params, "q"));
  const riskOnly = sp(params, "risk") === "1";
  const { page, size, from, to } = paging(params);

  let query = db.from("enrolments").select("id, enrolment_id, student_id, current_semester, status, created_at, profiles!enrolments_student_id_fkey(full_name, email, last_login_at), programs(code), batches(intake_label)", { count: "exact" });
  if (status) query = query.eq("status", status as (typeof STATUSES)[number]);
  if (program) query = query.eq("program_id", program);
  if (batch) query = query.eq("batch_id", batch);
  if (semester) query = query.eq("current_semester", Number(semester));
  if (q) {
    const { data: ids } = await db.from("profiles").select("id").or(`full_name.ilike.%${q}%,email.ilike.%${q}%,mobile.ilike.%${q}%`).limit(200);
    const studentIds = (ids ?? []).map((p) => p.id);
    query = studentIds.length ? query.or(`enrolment_id.ilike.%${q}%,student_id.in.(${studentIds.join(",")})`) : query.ilike("enrolment_id", `%${q}%`);
  }
  query = query.order("created_at", { ascending: false }).range(from, to);

  const [{ data, count }, programs, batches, counts] = await Promise.all([
    query,
    db.from("programs").select("id, code, name").order("code"),
    program ? db.from("batches").select("id, intake_label").eq("program_id", program).order("start_date", { ascending: false }) : Promise.resolve({ data: [] as { id: string; intake_label: string }[] }),
    Promise.all([
      db.from("enrolments").select("id", { count: "exact", head: true }).eq("status", "ACTIVE").then((r) => r.count ?? 0),
      db.from("enrolments").select("id", { count: "exact", head: true }).eq("status", "ENROLLED").then((r) => r.count ?? 0),
      db.from("enrolments").select("id", { count: "exact", head: true }).in("status", ["SUSPENDED", "BACKLOG"]).then((r) => r.count ?? 0),
    ]),
  ]);

  const rows = data ?? [];
  const studentIds = rows.map((r) => r.student_id);
  const [mentors, dues, risks] = await Promise.all([
    studentIds.length ? db.from("mentor_assignments").select("student_id, mentor:mentor_id(full_name)").in("student_id", studentIds).eq("active", true) : Promise.resolve({ data: [] }),
    studentIds.length ? db.from("invoices").select("student_id").in("student_id", studentIds).in("status", ["due", "overdue"]) : Promise.resolve({ data: [] }),
    riskMap(db, studentIds).then((m) => studentIds.map((id) => m.get(id) ?? null)),
  ]);
  const mentorBy = new Map<string, string>();
  ((mentors.data ?? []) as unknown as { student_id: string; mentor: { full_name: string } | null }[]).forEach((m) => mentorBy.set(m.student_id, m.mentor?.full_name ?? "—"));
  const dueSet = new Set((dues.data ?? []).map((d) => d.student_id));
  const riskBy = new Map<string, { level?: string; score?: number } | null>();
  studentIds.forEach((id, i) => riskBy.set(id, risks[i]));

  const visible = riskOnly ? rows.filter((r) => ["medium", "high"].includes(riskBy.get(r.student_id)?.level ?? "")) : rows;
  const filterParams = { status, program, batch, semester, q, risk: riskOnly ? "1" : "" };
  const exportQs = qs(filterParams);

  return (
    <div>
      <PageHeader
        title="Students" subtitle="Every enrolment across programs: lifecycle, mentor, fees, risk — with CSV/XLSX export and bulk import." icon={Users} image="/brand/ssu-iconic-building-wide.webp"
        actions={
          <>
            <Button asChild variant="gold" size="sm"><Link href="/admin/students/import"><Upload /> Bulk import</Link></Button>
            <Button asChild variant="outline" size="sm" className="bg-white/90"><a href={`/api/admin/students/export${exportQs}${exportQs ? "&" : "?"}format=csv`}><Download /> CSV</a></Button>
            <Button asChild variant="outline" size="sm" className="bg-white/90"><a href={`/api/admin/students/export${exportQs}${exportQs ? "&" : "?"}format=xlsx`}><FileSpreadsheet /> XLSX</a></Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Active" value={counts[0]} icon={UserCheck} tone="green" href="/admin/students?status=ACTIVE" />
        <StatCard label="Enrolled (not started)" value={counts[1]} icon={Users} href="/admin/students?status=ENROLLED" />
        <StatCard label="Suspended / backlog" value={counts[2]} icon={PauseCircle} tone="muted" href="/admin/students?status=SUSPENDED" />
        <StatCard label="Total enrolments" value={count ?? 0} icon={Users} tone="gold" />
      </div>

      <FilterBar action="/admin/students">
        <Field label="Search"><Input name="q" defaultValue={q} placeholder="Enrolment ID, name, email, mobile" className="h-9 w-56" /></Field>
        <Field label="Status"><Select name="status" defaultValue={status} className="h-9 w-40"><option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
        <Field label="Program"><Select name="program" defaultValue={program} className="h-9 w-44"><option value="">All programs</option>{(programs.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</Select></Field>
        <Field label="Batch"><Select name="batch" defaultValue={batch} className="h-9 w-36" disabled={!program}><option value="">{program ? "All batches" : "Pick program"}</option>{(batches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.intake_label}</option>)}</Select></Field>
        <Field label="Semester"><Input name="semester" type="number" min={1} defaultValue={semester} className="h-9 w-20" /></Field>
        <Field label="Risk"><Select name="risk" defaultValue={riskOnly ? "1" : ""} className="h-9 w-32"><option value="">Any</option><option value="1">At-risk only</option></Select></Field>
      </FilterBar>

      {visible.length === 0 ? (
        <EmptyState icon={Users} title="No students match" description="Try different filters, or import students in bulk." action={<Button asChild variant="gold"><Link href="/admin/students/import"><Upload /> Bulk import</Link></Button>} />
      ) : (
        <>
          <Table>
            <THead>
              <TR><TH>Enrolment ID</TH><TH>Student</TH><TH>Program / Batch</TH><TH>Sem</TH><TH>Status</TH><TH>Mentor</TH><TH>Fees</TH><TH>Last login</TH><TH>Risk</TH></TR>
            </THead>
            <TBody>
              {visible.map((r) => {
                const risk = riskBy.get(r.student_id);
                const lvl = risk?.level ?? "low";
                return (
                  <TR key={r.id}>
                    <TD className="font-mono text-xs"><Link href={`/admin/students/${r.id}`} className="text-primary hover:underline">{r.enrolment_id}</Link></TD>
                    <TD><div className="font-medium">{r.profiles?.full_name}</div><div className="text-xs text-muted-foreground">{r.profiles?.email}</div></TD>
                    <TD><div className="font-semibold">{r.programs?.code}</div><div className="text-xs text-muted-foreground">{r.batches?.intake_label}</div></TD>
                    <TD className="tabular-nums">{r.current_semester}</TD>
                    <TD><StatusBadge status={r.status} /></TD>
                    <TD className="text-xs">{mentorBy.get(r.student_id) ?? <span className="text-muted-foreground">Unassigned</span>}</TD>
                    <TD>{dueSet.has(r.student_id) ? <Pill tone="gold">Due</Pill> : <Pill tone="green">Clear</Pill>}</TD>
                    <TD className="whitespace-nowrap text-xs">{r.profiles?.last_login_at ? fmtDateTime(r.profiles.last_login_at) : <span className="text-muted-foreground">Never</span>}</TD>
                    <TD><Pill tone={lvl === "high" ? "red" : lvl === "medium" ? "gold" : "green"} icon={lvl !== "low" ? AlertTriangle : undefined} title={`Score ${risk?.score ?? 0}`}>{lvl}</Pill></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pagination page={page} size={size} total={count ?? 0} basePath="/admin/students" params={filterParams} />
        </>
      )}
    </div>
  );
}
