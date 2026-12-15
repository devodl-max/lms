import { notFound } from "next/navigation";
import { checkEligibility, normalizeHistory } from "@/lib/eligibility";
import Link from "next/link";
import { FolderKanban, Mail, Phone, Fingerprint, GraduationCap, FileText, Wallet, History, CheckCircle2, AlertTriangle, User, ArrowRight, BookMarked, Trophy, Briefcase } from "lucide-react";
import { formatAbcId, testName } from "@/lib/apply-catalog";
import type { Address, EntranceTestRow, KycRecord, WorkRow } from "@/lib/apply";
import { Button } from "@/components/ui/button";
import { PageHeader, Section, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime, inr, titleCase } from "@/lib/utils";
import { adminCtx, applicantName } from "../../_components/p1-lib";
import { KeyVal, Pill, Timeline } from "../../_components/p1-ui";
import { DocPreviewer, type DocItem } from "./doc-previewer";
import { StatusActions, RemarkForm } from "./status-actions";

export const dynamic = "force-dynamic";

export default async function ApplicationPage({ params }: PageProps<"/admin/admissions/[applicationId]">) {
  const { applicationId } = await params;
  const { db } = await adminCtx();
  const { data: app } = await db.from("applications").select("*, programs(id, code, name, level, eligibility_criteria, fee_structure), batches(id, intake_label, start_date)").eq("id", applicationId).maybeSingle();
  if (!app) notFound();

  const [{ data: docs }, { data: transitions }, { data: invoices }, { data: enrolment }, { data: actors }] = await Promise.all([
    db.from("application_documents").select("*").eq("application_id", app.id).order("created_at"),
    db.from("status_transitions").select("*").eq("entity_type", "application").eq("entity_id", app.id).order("created_at", { ascending: false }),
    db.from("invoices").select("*, payments(receipt_no, amount, status, gateway, created_at)").eq("application_id", app.id).order("created_at"),
    db.from("enrolments").select("id, enrolment_id, status").eq("application_id", app.id).maybeSingle(),
    db.from("profiles").select("id, full_name").overlaps("roles", ["admin", "super_admin"]),
  ]);
  const actorName = (id?: string | null) => (id && id === app.user_id ? "Applicant" : (actors ?? []).find((a) => a.id === id)?.full_name ?? (id ? "Staff" : "Applicant / system"));

  // Signed URLs for the document previewer (bucket: application-docs, private).
  const docItems: DocItem[] = await Promise.all(
    (docs ?? []).map(async (d) => {
      const { data: signed } = await db.storage.from("application-docs").createSignedUrl(d.file_ref, 60 * 15);
      const ext = d.file_ref.split(".").pop()?.toLowerCase() ?? "";
      return { id: d.id, type: d.type, file_ref: d.file_ref, url: signed?.signedUrl ?? null, kind: ext === "pdf" ? "pdf" : ["png", "jpg", "jpeg", "webp", "gif"].includes(ext) ? "image" : "other", status: d.verification_status, remark: d.remark, updated_at: d.updated_at };
    }),
  );
  const acceptedCount = docItems.filter((d) => d.status === "accepted").length;
  const allAccepted = docItems.length > 0 && acceptedCount === docItems.length;
  const pendingDocs = docItems.filter((d) => d.status === "pending").length;
  // Next application needing review (oldest first) for a continuous queue flow.
  const { data: nextApp } = await db.from("applications").select("id").in("status", ["APPLICANT", "VERIFIED"]).neq("id", app.id).order("submitted_at", { ascending: true, nullsFirst: false }).limit(1).maybeSingle();

  const a = (app.applicant ?? {}) as Record<string, unknown>;
  const name = applicantName(app.applicant);
  const photo = docItems.find((d) => d.type === "photo")?.url ?? null;
  const history = Array.isArray(app.academic_history) ? (app.academic_history as Record<string, unknown>[]) : [];
  // Recomputed live with the current programme criteria (the stored snapshot may predate rule changes).
  const live = checkEligibility(app.programs?.eligibility_criteria ?? null, normalizeHistory(app.academic_history), (app.programs as { level?: string } | null)?.level);
  const elig = { eligible: live.ok, warnings: live.warnings, notes: [] as string[] };
  const remarks = Array.isArray(app.remarks) ? (app.remarks as { by?: string; at?: string; text?: string; status?: string }[]) : [];
  const skipKeys = new Set(["full_name", "name", "first_name", "last_name", "email", "mobile", "dob", "gender", "category", "address", "permanent_address", "photo", "pwd_type", "pwd_percent"]);
  const extra = Object.entries(a).filter(([k, v]) => !skipKeys.has(k) && ((typeof v === "string" && v) || typeof v === "number"));
  const fmtAddr = (v: unknown) => (v && typeof v === "object" ? [(v as Address).line1, (v as Address).line2, (v as Address).city, (v as Address).state, (v as Address).pincode].filter(Boolean).join(", ") : typeof v === "string" ? v : "");
  const address = fmtAddr(a.address);
  const permanent = fmtAddr(a.permanent_address);
  const kyc = (app.kyc && typeof app.kyc === "object" ? app.kyc : null) as KycRecord | null;
  const tests = (Array.isArray(app.entrance_tests) ? app.entrance_tests : []) as EntranceTestRow[];
  const work = (Array.isArray(app.work_experience) ? app.work_experience : []) as WorkRow[];

  return (
    <div>
      <PageHeader
        title={name}
        subtitle={`${app.programs?.name ?? ""} · ${app.batches?.intake_label ?? "no batch"} · ${app.tracking_id}`}
        icon={FolderKanban}
        crumbs={[{ label: "Admissions", href: "/admin/admissions" }, { label: app.tracking_id }]}
        actions={<div className="flex items-center gap-2"><StatusBadge status={app.status} className="bg-white/90 text-sm" />{nextApp ? <Button asChild size="sm" variant="gold"><Link href={`/admin/admissions/${nextApp.id}`}>Next in queue <ArrowRight /></Link></Button> : null}</div>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Left column: applicant + academics */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-wrap items-start gap-4 pt-5">
              <Avatar src={photo} name={name} size="xl" />
              <div className="min-w-0 flex-1">
                <div className="font-display text-xl font-semibold">{name}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Pill tone={app.email_verified_at ? "green" : "muted"} icon={Mail}>{app.email ?? "no email"}</Pill>
                  <Pill tone={app.mobile_verified_at ? "green" : "muted"} icon={Phone}>{app.mobile ?? "no mobile"}</Pill>
                  <Pill tone={app.aadhaar_verified ? "green" : "muted"} icon={Fingerprint}>{app.aadhaar_verified ? `Aadhaar verified${kyc ? " · DigiLocker" : ""}` : "Aadhaar pending"}</Pill>
                  <Pill tone={app.abc_id ? "green" : "muted"} icon={BookMarked}>{app.abc_id ? `ABC ${formatAbcId(app.abc_id)}` : "No ABC / APAAR ID"}</Pill>
                  {enrolment ? <Link href={`/admin/students/${enrolment.id}`}><Pill tone="maroon" icon={GraduationCap}>{enrolment.enrolment_id}</Pill></Link> : null}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 sm:grid-cols-3">
                  <KeyVal label="Date of birth">{fmtDate(String(a.dob ?? ""))}</KeyVal>
                  <KeyVal label="Gender">{String(a.gender ?? "—")}</KeyVal>
                  <KeyVal label="Category">{String(a.category ?? "—")}</KeyVal>
                  <KeyVal label="Submitted">{fmtDateTime(app.submitted_at)}</KeyVal>
                  <KeyVal label="Consent">{app.consent_accepted_at ? `v${app.privacy_version ?? "1"} · ${fmtDate(app.consent_accepted_at)}` : "Not accepted"}</KeyVal>
                  <KeyVal label="User account">{app.user_id ? <Pill tone="green" icon={User}>Linked</Pill> : <Pill tone="muted">None yet</Pill>}</KeyVal>
                  {a.pwd ? <KeyVal label="PwD">{`${String(a.pwd_type ?? "Yes")}${a.pwd_percent ? ` · ${String(a.pwd_percent)}%` : ""}`}</KeyVal> : null}
                  {permanent ? <KeyVal label="Permanent address" className="col-span-2 sm:col-span-3">{permanent}</KeyVal> : null}
                  {address && address !== permanent ? <KeyVal label={permanent ? "Correspondence address" : "Address"} className="col-span-2 sm:col-span-3">{address}</KeyVal> : null}
                  {kyc ? <KeyVal label="eKYC (DigiLocker)" className="col-span-2 sm:col-span-3">{`${kyc.name} · DOB ${fmtDate(kyc.dob)} · ${kyc.gender} · verified ${fmtDateTime(kyc.verified_at)}${kyc.name_match ? "" : " · name mismatch"}${kyc.source !== "digilocker" ? " (test mode)" : ""}`}</KeyVal> : null}
                  {extra.map(([k, v]) => <KeyVal key={k} label={titleCase(k)}>{String(v)}</KeyVal>)}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between">
              <div><CardTitle className="text-base">Academic history</CardTitle><CardDescription>As declared by the applicant</CardDescription></div>
              {elig.eligible === undefined ? <Pill tone="muted">Eligibility not checked</Pill> : elig.eligible ? <Pill tone="green" icon={CheckCircle2}>Eligible</Pill> : <Pill tone="red" icon={AlertTriangle}>Eligibility warning</Pill>}
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <EmptyState icon={GraduationCap} title="No academic history provided" className="py-6" />
              ) : (
                <Table>
                  <THead><TR><TH>Level</TH><TH>Board / University</TH><TH>Institution</TH><TH>Degree / stream</TH><TH>Year</TH><TH>Marks / %</TH></TR></THead>
                  <TBody>
                    {history.map((h, i) => (
                      <TR key={i}>
                        <TD className="font-medium">{String(h.level ?? h.qualification ?? "—")}</TD>
                        <TD>{String(h.board ?? h.university ?? "—")}</TD>
                        <TD>{String(h.institution || h.school || "—")}</TD>
                        <TD>{String(h.stream || "—")}</TD>
                        <TD>{String(h.year ?? h.passing_year ?? "—")}{h.status === "appearing" ? " (awaited)" : ""}</TD>
                        <TD>{h.score_type === "cgpa" ? `${String(h.cgpa)}/${String(h.cgpa_scale)} CGPA ≈ ${String(h.percentage)}%` : String(h.percent ?? h.percentage ?? h.marks ?? h.cgpa ?? "—")}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
              {(elig.warnings?.length || elig.notes?.length) ? (
                <ul className="mt-3 space-y-1 text-sm">
                  {[...(elig.warnings ?? []), ...(elig.notes ?? [])].map((w, i) => <li key={i} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 text-gold" /> {w}</li>)}
                </ul>
              ) : null}
              <details className="mt-3 text-xs text-muted-foreground">
                <summary className="cursor-pointer">Program eligibility criteria</summary>
                <pre className="mt-1 overflow-x-auto rounded-lg bg-muted p-2">{JSON.stringify(app.programs?.eligibility_criteria ?? {}, null, 2)}</pre>
              </details>
            </CardContent>
          </Card>

          {tests.length || work.length || a.no_entrance_test ? (
            <Card>
              <CardHeader><CardTitle className="text-base">Entrance tests &amp; work experience</CardTitle><CardDescription>As declared; scorecards are in Documents</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                {tests.length ? (
                  <Table>
                    <THead><TR><TH><Trophy className="mr-1 inline h-3.5 w-3.5" />Test</TH><TH>Year</TH><TH>Roll no.</TH><TH>Score</TH><TH>Percentile</TH></TR></THead>
                    <TBody>{tests.map((t, i) => <TR key={i}><TD className="font-medium">{testName(t.test, t.test_other)}</TD><TD>{t.year}</TD><TD>{t.roll_no || "—"}</TD><TD>{t.score || "—"}</TD><TD>{t.percentile || "—"}</TD></TR>)}</TBody>
                  </Table>
                ) : <p className="text-sm text-muted-foreground">No entrance test declared.</p>}
                {work.length ? (
                  <Table>
                    <THead><TR><TH><Briefcase className="mr-1 inline h-3.5 w-3.5" />Organisation</TH><TH>Designation</TH><TH>Sector</TH><TH>Period</TH></TR></THead>
                    <TBody>{work.map((w, i) => <TR key={i}><TD className="font-medium">{w.organisation}</TD><TD>{w.designation}</TD><TD>{w.sector || "—"}</TD><TD>{w.from} → {w.current ? "present" : w.to}</TD></TR>)}</TBody>
                  </Table>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <Section title="Documents" description={`${acceptedCount}/${docItems.length} accepted · bucket application-docs`}>
            {docItems.length === 0 ? (
              <EmptyState icon={FileText} title="No documents uploaded" description="The applicant has not uploaded any documents yet." />
            ) : (
              <DocPreviewer docs={docItems} />
            )}
          </Section>
        </div>

        {/* Right column: actions, fees, timeline */}
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Status actions</CardTitle><CardDescription>Every change notifies via dashboard, email and SMS.</CardDescription></CardHeader>
            <CardContent>
              <StatusActions id={app.id} status={app.status} pendingDocs={pendingDocs} allDocsAccepted={allAccepted} hasInvoice={(invoices ?? []).some((i) => i.status === "due" || i.status === "overdue")} defaultAmount={(invoices ?? []).find((i) => i.status === "due")?.amount ?? null} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wallet className="h-4 w-4" /> Fees</CardTitle></CardHeader>
            <CardContent>
              {(invoices ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No invoice yet. Shortlisting raises the first instalment.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {(invoices ?? []).map((inv) => (
                    <li key={inv.id} className="rounded-lg border p-2">
                      <div className="flex items-center justify-between"><span className="font-mono text-xs">{inv.invoice_no}</span><StatusBadge status={inv.status} /></div>
                      <div className="mt-1 flex items-center justify-between"><span className="font-semibold">{inr(inv.amount)}</span><span className="text-xs text-muted-foreground">due {fmtDate(inv.due_at)}</span></div>
                      {(inv.payments ?? []).map((p, i) => <div key={i} className="mt-1 text-xs text-muted-foreground">Receipt {p.receipt_no} · {inr(p.amount)} · {p.gateway} · {fmtDate(p.created_at)}</div>)}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" /> Remarks & history</CardTitle></CardHeader>
            <CardContent>
              <RemarkForm id={app.id} />
              <div className="mt-4">
                {remarks.length === 0 && (transitions ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No remarks yet.</p>
                ) : (
                  <Timeline
                    items={[
                      ...remarks.map((r) => ({ title: r.text || "(no text)", meta: `${actorName(r.by)} · ${fmtDateTime(r.at)}${r.status ? " · " + r.status : ""}`, tone: "gold" as const, at: r.at ?? "" })),
                      ...(transitions ?? []).map((t) => ({ title: <span>{t.from_status ?? "—"} → <b>{t.to_status}</b></span>, meta: `${actorName(t.actor_id)} · ${fmtDateTime(t.created_at)}`, body: t.reason, tone: ["REJECTED", "WITHDRAWN"].includes(t.to_status) ? ("red" as const) : ("green" as const), at: t.created_at })),
                    ].sort((x, y) => (y.at > x.at ? 1 : -1))}
                  />
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
