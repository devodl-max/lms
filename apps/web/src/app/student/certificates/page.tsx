import Link from "next/link";
import { getBranding } from "@/lib/branding";
import Image from "next/image";
import { Award, FileCheck2, Download, QrCode, CheckCircle2, XCircle, ShieldCheck, GraduationCap, Share2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { fmtDate, titleCase, cn } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { ReadOnlyBanner } from "../_components/misc";

type Check = { ok: boolean; detail: string };
type Eligibility = { eligible: boolean; checks: Record<string, Check> };

const CERT_LABEL: Record<string, string> = { marksheet: "Semester marksheet", provisional: "Provisional certificate", degree: "Degree certificate", id_card: "Student ID card", hall_ticket: "Hall ticket", receipt: "Fee receipt" };
const CHECK_LABEL: Record<string, string> = { all_semesters_passed: "All semesters passed", project_done: "Project / viva passed", no_dues: "No fee dues", min_duration: "Minimum duration met" };

/** Certificates & degree: download issued PDFs (QR-verifiable) and see degree eligibility checks. */
export default async function CertificatesPage() {
  const { enrolment, readOnly } = await getStudentContext();
  if (!enrolment) return <div><PageHeader title="Certificates" icon={Award} /><EmptyState icon={Award} title="No enrolment yet" description="Certificates appear here once issued." /></div>;
  const supabase = await createClient();
  const [{ data: certs }, { data: elig }] = await Promise.all([
    supabase.from("certificates").select("*").eq("enrolment_id", enrolment.id).neq("type", "hall_ticket").order("issued_at", { ascending: false }),
    supabase.rpc("check_degree_eligibility", { p_enrolment_id: enrolment.id }),
  ]);
  const eligibility = (elig ?? { eligible: false, checks: {} }) as Eligibility;
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  // Social sharing is off unless the admin enables it (Settings → Limits).
  const { limits } = await getBranding();
  const linkedIn = (c: { type: string; issued_at: string; verification_url: string | null; qr_token: string }) =>
    `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=${encodeURIComponent(`${CERT_LABEL[c.type] ?? c.type} · ${enrolment.program?.name ?? ""}`)}&organizationName=${encodeURIComponent("Sri Sri University")}&issueYear=${new Date(c.issued_at).getFullYear()}&issueMonth=${new Date(c.issued_at).getMonth() + 1}&certUrl=${encodeURIComponent(c.verification_url ?? `${base}/verify/${c.qr_token}`)}&certId=${c.qr_token}`;
  const graduated = ["GRADUATED", "ALUMNI"].includes(enrolment.status);

  return (
    <div>
      <PageHeader title="Certificates & degree" subtitle="Every certificate carries a QR code and a tamper-evident hash. Anyone can verify it online." icon={Award} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment.status} /> : null}

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className={cn("lg:col-span-2", eligibility.eligible || graduated ? "border-green/40" : "")}>
          <CardHeader className="flex flex-row items-center gap-3">
            <div className={cn("flex h-12 w-12 items-center justify-center rounded-xl", eligibility.eligible || graduated ? "bg-green/10 text-green" : "bg-gold/20 text-maroon")}><GraduationCap className="h-6 w-6" /></div>
            <div>
              <CardTitle>Degree eligibility</CardTitle>
              <CardDescription>{graduated ? "Degree awarded — congratulations!" : eligibility.eligible ? "You meet every requirement. The exam cell will issue your degree." : "Requirements still to complete are marked below."}</CardDescription>
            </div>
            <div className="ml-auto"><StatusBadge status={enrolment.status} /></div>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {Object.entries(eligibility.checks ?? {}).map(([k, c]) => (
              <div key={k} className={cn("flex items-start gap-2 rounded-xl border p-3", c.ok ? "border-green/30 bg-green/5" : "border-destructive/20 bg-destructive/5")}>
                {c.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />}
                <div><div className="text-sm font-semibold">{CHECK_LABEL[k] ?? titleCase(k)}</div><div className="text-xs text-muted-foreground">{c.detail}</div></div>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="flex flex-col items-center justify-center p-5 text-center">
          <div className="relative h-20 w-20"><Image src="/brand/ssu-logo.png" alt="SSU seal" fill sizes="80px" className="object-contain" /></div>
          <div className="mt-2 font-semibold">Verify any certificate</div>
          <p className="text-xs text-muted-foreground">Employers scan the QR or enter the token.</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/verify"><ShieldCheck /> Open verifier</Link></Button>
        </Card>
      </div>

      {enrolment.status === "DEGREE_ELIGIBLE" ? <p className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-3 text-sm" data-testid="degree-processing">You have passed all semesters. Your degree certificate is being issued and will appear here (with an email to you) once the Controller of Examinations approves it.</p> : null}
      <Section title="Issued documents">
        {!certs?.length ? (
          <EmptyState icon={FileCheck2} title="No certificates yet" description="Marksheets appear after results are published; degree certificates after graduation." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {certs.map((c) => (
              <div key={c.id} className="ssu-card overflow-hidden">
                <div className={cn("flex items-center gap-3 px-4 py-3 text-white", c.type === "degree" ? "ssu-gradient" : c.type === "provisional" ? "bg-green" : "bg-maroon-light")}>
                  <Award className="h-6 w-6 text-gold-light" />
                  <div className="min-w-0"><div className="truncate font-semibold">{CERT_LABEL[c.type] ?? titleCase(c.type)}</div><div className="text-xs text-white/80">Issued {fmtDate(c.issued_at)}</div></div>
                </div>
                <div className="space-y-3 p-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground"><QrCode className="h-4 w-4" /><span className="truncate font-mono">{c.qr_token}</span></div>
                  {c.sha256 ? <div className="truncate font-mono text-[10px] text-muted-foreground" title={c.sha256}>SHA-256 {c.sha256}</div> : null}
                  <div className="flex gap-2">
                    <Button asChild size="sm"><a href={`/api/student/certificate/${c.id}`}><Download /> PDF</a></Button>
                    <Button asChild size="sm" variant="outline"><Link href={c.verification_url ?? `${base}/verify/${c.qr_token}`}><ShieldCheck /> Verify</Link></Button>
                    {limits.socialShare && c.valid && ["degree", "provisional"].includes(c.type) ? <Button asChild size="sm" variant="ghost"><a href={linkedIn(c)} target="_blank" rel="noopener noreferrer" data-testid="share-linkedin"><Share2 /> Add to LinkedIn</a></Button> : null}
                  </div>
                  {!c.valid ? <p className="text-xs font-semibold text-destructive">Revoked</p> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
