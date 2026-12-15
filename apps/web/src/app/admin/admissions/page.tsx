import { FolderKanban, Inbox, CheckCircle2, Clock, XCircle, Users } from "lucide-react";
import { safeSearch } from "@/lib/utils";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/blocks";
import { Input, Select, Field } from "@/components/ui/input";
import { adminCtx, paging, sp, type SP } from "../_components/p1-lib";
import { FilterBar, Pagination } from "../_components/p1-ui";
import { AdmissionsTable, type AdmissionRow } from "./admissions-table";

export const dynamic = "force-dynamic";

const STATUSES = ["APPLICANT", "VERIFIED", "SHORTLISTED", "FEE_PAID", "ENROLLED", "REJECTED", "WITHDRAWN", "DRAFT"] as const;

export default async function AdmissionsPage({ searchParams }: PageProps<"/admin/admissions">) {
  const params = (await searchParams) as SP;
  const { db } = await adminCtx();
  // Default view is the officer's work: applications awaiting review, oldest first (first come, first served).
  const status = sp(params, "status") || "review";
  const program = sp(params, "program");
  const batch = sp(params, "batch");
  const from = sp(params, "from");
  const to = sp(params, "to");
  const q = safeSearch(sp(params, "q"));
  const { page, size, from: rFrom, to: rTo } = paging(params);

  let query = db.from("applications").select("id, tracking_id, status, submitted_at, created_at, email, mobile, applicant, email_verified_at, mobile_verified_at, aadhaar_verified, programs(code, name), batches(intake_label), application_documents(verification_status)", { count: "exact" });
  if (status === "review") query = query.in("status", ["APPLICANT", "VERIFIED"]);
  else if (status === "all") query = query.neq("status", "DRAFT");
  else query = query.eq("status", status as (typeof STATUSES)[number]);
  if (program) query = query.eq("program_id", program);
  if (batch) query = query.eq("batch_id", batch);
  if (from) query = query.gte("submitted_at", new Date(from).toISOString());
  if (to) query = query.lte("submitted_at", new Date(to + "T23:59:59").toISOString());
  if (q) query = query.or(`tracking_id.ilike.%${q}%,email.ilike.%${q}%,mobile.ilike.%${q}%,applicant->>full_name.ilike.%${q}%`);
  query = query.order("submitted_at", { ascending: status === "review", nullsFirst: false }).range(rFrom, rTo);

  const [{ data, count }, programs, batches, counts] = await Promise.all([
    query,
    db.from("programs").select("id, code, name").order("code"),
    program ? db.from("batches").select("id, intake_label").eq("program_id", program).order("start_date", { ascending: false }) : Promise.resolve({ data: [] as { id: string; intake_label: string }[] }),
    Promise.all(["APPLICANT", "VERIFIED", "SHORTLISTED", "FEE_PAID", "REJECTED"].map((s) => db.from("applications").select("id", { count: "exact", head: true }).eq("status", s as (typeof STATUSES)[number]).then((r) => r.count ?? 0))),
  ]);

  const rows: AdmissionRow[] = (data ?? []).map((a) => {
    const docs = (a.application_documents ?? []) as { verification_status: string }[];
    return {
      id: a.id,
      tracking_id: a.tracking_id,
      name: ((a.applicant as { full_name?: string } | null)?.full_name ?? "Unnamed").toString(),
      email: a.email,
      mobile: a.mobile,
      program: a.programs?.code ?? "—",
      batch: a.batches?.intake_label ?? "—",
      status: a.status,
      submitted_at: a.submitted_at ?? a.created_at,
      docs_total: docs.length,
      docs_accepted: docs.filter((d) => d.verification_status === "accepted").length,
      email_verified: !!a.email_verified_at,
      mobile_verified: !!a.mobile_verified_at,
      aadhaar_verified: !!a.aadhaar_verified,
    };
  });

  const filterParams = { status, program, batch, from, to, q };

  return (
    <div>
      <PageHeader title="Admissions queue" subtitle="Verify documents, shortlist, raise fee invoices and enrol — across every program." icon={FolderKanban} image="/brand/ssu-iconic-building-wide.webp" />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Awaiting verification" value={counts[0]} icon={Inbox} tone="gold" href="/admin/admissions?status=APPLICANT" />
        <StatCard label="Verified" value={counts[1]} icon={CheckCircle2} href="/admin/admissions?status=VERIFIED" />
        <StatCard label="Shortlisted" value={counts[2]} icon={Clock} tone="green" href="/admin/admissions?status=SHORTLISTED" />
        <StatCard label="Fee paid" value={counts[3]} icon={Users} tone="green" href="/admin/admissions?status=FEE_PAID" />
        <StatCard label="Rejected" value={counts[4]} icon={XCircle} tone="muted" href="/admin/admissions?status=REJECTED" />
      </div>

      <FilterBar action="/admin/admissions">
        <Field label="Search"><Input name="q" defaultValue={q} placeholder="Tracking ID, name, email, mobile" className="h-9 w-56" /></Field>
        <Field label="Status">
          <Select name="status" defaultValue={status} className="h-9 w-40">
            <option value="review">Needs review (oldest first)</option>
            <option value="all">All (non-draft)</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Program">
          <Select name="program" defaultValue={program} className="h-9 w-44">
            <option value="">All programs</option>
            {(programs.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </Select>
        </Field>
        <Field label="Batch">
          <Select name="batch" defaultValue={batch} className="h-9 w-36" disabled={!program}>
            <option value="">{program ? "All batches" : "Pick program"}</option>
            {(batches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.intake_label}</option>)}
          </Select>
        </Field>
        <Field label="Submitted from"><Input type="date" name="from" defaultValue={from} className="h-9" /></Field>
        <Field label="to"><Input type="date" name="to" defaultValue={to} className="h-9" /></Field>
      </FilterBar>

      {rows.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No applications match" description="Adjust the filters, or wait for new applicants to submit from /apply." />
      ) : (
        <>
          <AdmissionsTable rows={rows} />
          <Pagination page={page} size={size} total={count ?? 0} basePath="/admin/admissions" params={filterParams} />
        </>
      )}
    </div>
  );
}
