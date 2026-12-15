import Link from "next/link";
import { GraduationCap, CheckCircle2, XCircle, FileBadge, Award, Users } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Tooltip, TooltipProvider } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/utils";
import { adminCtx, pageRange, spStr } from "../../_components/p2-lib";
import { ActionButton, ActionDialog, FilterBar, Pager } from "../../_components/p2-client";
import { issueCertificate, moveToAlumni, markDegreeEligible, revokeCertificate, reissueCertificate, approveCertificate } from "../actions";

type Check = { ok: boolean; detail: string };
type Elig = { eligible: boolean; checks: Record<string, Check> };

export default async function DegreesPage({ searchParams }: PageProps<"/admin/results/degrees">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const status = spStr(sp, "status", "");
  const q = spStr(sp, "q");
  const program = spStr(sp, "program");
  const { page, pageSize, from, to } = pageRange(sp, 25);
  const { data: programs } = await admin.from("programs").select("id, code").order("code");

  let query = admin.from("enrolments").select("id, enrolment_id, student_id, status, cgpa, credits_earned, current_semester, created_at, programs(code, name, duration_semesters), batches(intake_label)", { count: "exact" });
  query = status ? query.eq("status", status as "GRADUATED") : query.in("status", ["DEGREE_ELIGIBLE", "GRADUATED", "ALUMNI", "RESULT_DECLARED"]);
  if (program) query = query.eq("program_id", program);
  if (q) query = query.ilike("enrolment_id", `%${q}%`);
  const { data: enrols, count } = await query.order("updated_at", { ascending: false }).range(from, to);
  const ids = (enrols ?? []).map((e) => e.id);
  const studentIds = (enrols ?? []).map((e) => e.student_id);
  const [{ data: profiles }, { data: certs }] = await Promise.all([
    studentIds.length ? admin.from("profiles").select("id, full_name, email").in("id", studentIds) : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null }[] }),
    ids.length ? admin.from("certificates").select("id, enrolment_id, type, pdf_ref, issued_at, qr_token, verification_url, valid, revoked_at, status, approved_at").in("enrolment_id", ids).in("type", ["provisional", "degree"]) : Promise.resolve({ data: [] as { id: string; enrolment_id: string; type: string; pdf_ref: string | null; issued_at: string; qr_token: string; verification_url: string | null; valid: boolean; revoked_at: string | null; status: string; approved_at: string | null }[] }),
  ]);
  const elig = new Map<string, Elig>();
  await Promise.all((enrols ?? []).map(async (e) => {
    const { data } = await admin.rpc("check_degree_eligibility", { p_enrolment_id: e.id });
    if (data) elig.set(e.id, data as unknown as Elig);
  }));
  const { data: totals } = await admin.from("enrolments").select("status").in("status", ["DEGREE_ELIGIBLE", "GRADUATED", "ALUMNI"]);
  const tally = (totals ?? []).reduce<Record<string, number>>((a, t) => ({ ...a, [t.status]: (a[t.status] ?? 0) + 1 }), {});

  return (
    <div>
      <PageHeader title="Degree & Alumni" crumbs={[{ label: "Results", href: "/admin/results" }, { label: "Degrees" }]} icon={GraduationCap} image="/brand/ssu-iconic-building-wide.webp" subtitle="Eligibility checks, then issue → approve (maker-checker) → the learner downloads the certificate and gets an email. QR verification works once approved." />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Degree eligible" value={tally.DEGREE_ELIGIBLE ?? 0} icon={CheckCircle2} tone="gold" />
        <StatCard label="Graduated" value={tally.GRADUATED ?? 0} icon={Award} tone="green" />
        <StatCard label="Alumni" value={tally.ALUMNI ?? 0} icon={Users} tone="muted" />
      </div>
      <FilterBar>
        <Input name="q" placeholder="Enrolment ID" defaultValue={q} className="w-48" aria-label="Search enrolment id" />
        <Select name="program" defaultValue={program} className="w-40" aria-label="Program"><option value="">All programs</option>{(programs ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</Select>
        <Select name="status" defaultValue={status} className="w-44" aria-label="Status"><option value="">Eligible / Graduated / Alumni</option><option value="RESULT_DECLARED">Result declared (final sem)</option><option value="DEGREE_ELIGIBLE">Degree eligible</option><option value="GRADUATED">Graduated</option><option value="ALUMNI">Alumni</option></Select>
      </FilterBar>
      {!enrols?.length ? <EmptyState icon={GraduationCap} title="No students at this stage" description="Students appear here once the promotion engine marks them DEGREE_ELIGIBLE after their final semester." /> : (
        <TooltipProvider>
          <Table>
            <THead><TR><TH>Student</TH><TH>Program</TH><TH>Status</TH><TH>CGPA</TH><TH>Eligibility checks</TH><TH>Certificates</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {enrols.map((e) => {
                const p = profiles?.find((x) => x.id === e.student_id);
                const pr = e.programs as unknown as { code: string; name: string; duration_semesters: number };
                const b = e.batches as unknown as { intake_label: string };
                const el = elig.get(e.id);
                const mine = (certs ?? []).filter((c) => c.enrolment_id === e.id);
                const hasDegree = mine.some((c) => c.type === "degree" && c.valid);
                const hasProvisional = mine.some((c) => c.type === "provisional" && c.valid);
                return (
                  <TR key={e.id}>
                    <TD><div className="font-medium">{p?.full_name}</div><div className="font-mono text-[10px] text-muted-foreground">{e.enrolment_id}</div></TD>
                    <TD>{pr.code} <span className="text-xs text-muted-foreground">· {b.intake_label}</span></TD>
                    <TD><StatusBadge status={e.status} /></TD>
                    <TD className="font-semibold">{e.cgpa ?? "—"}</TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        {el ? Object.entries(el.checks).map(([k, c]) => (
                          <Tooltip key={k} content={c.detail}>
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${c.ok ? "border-green/30 bg-green/10 text-green" : "border-destructive/30 bg-destructive/10 text-destructive"}`}>
                              {c.ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}{k.replace(/_/g, " ")}
                            </span>
                          </Tooltip>
                        )) : <span className="text-xs text-muted-foreground">—</span>}
                      </div>
                    </TD>
                    <TD>
                      <div className="flex flex-col gap-0.5">
                        {mine.length === 0 ? <span className="text-xs text-muted-foreground">none</span> : mine.map((c) => (
                          <span key={c.id} className={`flex flex-wrap items-center gap-1 text-xs ${c.valid ? "" : "opacity-60"}`} data-testid={`cert-${c.type}${c.valid ? "" : "-revoked"}`}>
                            <Badge variant={!c.valid ? "destructive" : c.status !== "approved" ? "gold" : c.type === "degree" ? "success" : "secondary"}>{c.type}{!c.valid ? " · revoked" : c.status !== "approved" ? " · awaiting approval" : ""}</Badge>
                            <span className="text-muted-foreground">{fmtDate(c.issued_at)}</span>
                            {c.pdf_ref ? <Link className="text-primary hover:underline" href={`/api/admin/certificates/file?path=${encodeURIComponent(c.pdf_ref)}`}>PDF</Link> : null}
                            <Link className="text-primary hover:underline" href={`/verify/${c.qr_token}`} target="_blank">verify</Link>
                            {c.valid && c.status !== "approved" ? <ActionButton size="sm" variant="success" className="h-6 px-2 text-xs" icon={CheckCircle2} confirm={`Approve this ${c.type} certificate? The learner will be emailed and can download it.`} action={approveCertificate.bind(null, c.id)}>Approve</ActionButton> : null}
                            {c.valid ? (
                              <>
                                <ActionDialog title={`Reissue ${c.type} certificate`} description="Generates a new PDF and QR from the current record (e.g. after a name correction). The old QR will verify as revoked." submitLabel="Reissue" trigger={<Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs">Reissue</Button>} action={reissueCertificate.bind(null, c.id)}>
                                  <Field label="Reason" required><Input name="reason" required minLength={5} placeholder="Name corrected per affidavit" /></Field>
                                </ActionDialog>
                                <ActionDialog title={`Revoke ${c.type} certificate`} description="The QR will verify as revoked. Personal details are no longer shown to verifiers." submitLabel="Revoke" variant="destructive" trigger={<Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs text-destructive">Revoke</Button>} action={revokeCertificate.bind(null, c.id)}>
                                  <Field label="Reason" required><Input name="reason" required minLength={5} placeholder="Malpractice finding UFM/2026/12" /></Field>
                                </ActionDialog>
                              </>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    </TD>
                    <TD className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        {e.status === "RESULT_DECLARED" || e.status === "PROMOTED" ? <ActionButton size="sm" variant="outline" disabled={!el?.eligible} action={markDegreeEligible.bind(null, e.id)}>Mark eligible</ActionButton> : null}
                        {["DEGREE_ELIGIBLE", "GRADUATED"].includes(e.status) && !hasProvisional ? <ActionButton size="sm" variant="outline" icon={FileBadge} action={issueCertificate.bind(null, e.id, "provisional")}>Provisional</ActionButton> : null}
                        {["DEGREE_ELIGIBLE", "GRADUATED"].includes(e.status) && !hasDegree ? <ActionButton size="sm" variant="gold" icon={Award} disabled={!el?.eligible} confirm="Generate the degree certificate and send it for approval? The learner is marked GRADUATED and emailed once it is approved." action={issueCertificate.bind(null, e.id, "degree")}>Degree</ActionButton> : null}
                        {e.status === "GRADUATED" ? <ActionButton size="sm" variant="secondary" icon={Users} action={moveToAlumni.bind(null, e.id)}>To Alumni</ActionButton> : null}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pager page={page} pageSize={pageSize} total={count ?? 0} />
        </TooltipProvider>
      )}
    </div>
  );
}
