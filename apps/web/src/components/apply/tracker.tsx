import Link from "next/link";
import { FileText, ShieldCheck, Star, Wallet, UserCheck, XCircle, Download, IdCard, LogIn, Clock, MessageSquareText, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Section } from "@/components/ui/blocks";
import { StatusTimeline } from "@/components/study-flow";
import { ReuploadButton } from "./reupload-button";
import { STATUS_FLOW, type TrackerData } from "@/lib/apply";
import { docLabel } from "@/lib/apply-catalog";
import { payNow } from "@/app/apply/status/actions";
import { cn, fmtDate, fmtDateTime, inr } from "@/lib/utils";

const STEP_ICONS = { APPLICANT: FileText, VERIFIED: ShieldCheck, SHORTLISTED: Star, FEE_PAID: Wallet, ENROLLED: UserCheck } as const;
const STEP_LABELS = { APPLICANT: "Submitted", VERIFIED: "Verified", SHORTLISTED: "Shortlisted", FEE_PAID: "Fee paid", ENROLLED: "Enrolled" } as const;

/** Visual application tracker shared by /apply/status/[trackingId] and /applicant. */
export function ApplicationTracker({ data, portal, ownsDraft }: { data: TrackerData; portal?: boolean; ownsDraft?: boolean }) {
  const { application: a, program, batch, documents, transitions, invoice, payment, enrolment, fee } = data;
  const applicant = (a.applicant ?? {}) as { full_name?: string };
  const terminal = a.status === "REJECTED" || a.status === "WITHDRAWN";
  const idx = STATUS_FLOW.indexOf(a.status as (typeof STATUS_FLOW)[number]);
  const current = terminal ? Math.max(STATUS_FLOW.indexOf((transitions.filter((t) => STATUS_FLOW.includes(t.from_status as never)).at(-1)?.from_status ?? "APPLICANT") as never), 0) : a.status === "DRAFT" ? -1 : idx;
  const remarks = (Array.isArray(a.remarks) ? a.remarks : []) as { by?: string; at?: string; text?: string; status?: string }[];
  const paid = invoice?.status === "paid" || payment?.status === "captured";

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tracking ID</div>
              <div className="font-mono text-xl font-bold text-maroon">{a.tracking_id}</div>
            </div>
            <StatusBadge status={a.status} className="ml-auto text-sm" />
          </div>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div><div className="text-xs text-muted-foreground">Applicant</div><div className="font-semibold">{applicant.full_name ?? "—"}</div></div>
            <div><div className="text-xs text-muted-foreground">Programme</div><div className="font-semibold">Online {program.code} · {program.name}</div></div>
            <div><div className="text-xs text-muted-foreground">Batch</div><div className="font-semibold">{batch ? `${batch.intake_label} (starts ${fmtDate(batch.start_date)})` : "—"}</div></div>
          </div>
          {a.submitted_at ? <div className="mt-3 text-xs text-muted-foreground"><Clock className="mr-1 inline h-3.5 w-3.5" />Submitted {fmtDateTime(a.submitted_at)}</div> : null}
        </div>
        {enrolment ? (
          <div className="flex flex-col justify-center rounded-2xl border border-green/40 bg-green/5 p-5 text-center">
            <UserCheck className="mx-auto h-8 w-8 text-green" />
            <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Enrolment ID</div>
            <div className="font-mono text-lg font-bold text-green">{enrolment.enrolment_id}</div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button asChild size="sm" variant="outline"><a href={`/api/idcard/${enrolment.id}`} target="_blank" rel="noreferrer"><IdCard /> ID card</a></Button>
              {!portal ? <Button asChild size="sm"><Link href="/login?tab=applicant"><LogIn /> Sign in to LMS</Link></Button> : <Button asChild size="sm"><Link href="/student">Go to my dashboard</Link></Button>}
            </div>
          </div>
        ) : null}
      </div>

      {/* Timeline */}
      <div className="rounded-2xl border bg-card p-5">
        {a.status === "DRAFT" ? (
          ownsDraft ? (
            <EmptyState icon={FileText} title="Application not submitted yet" description="Your draft is saved in this browser. Continue where you left off and submit it." action={<Button asChild><Link href={`/apply/${program.code}`}>Continue application</Link></Button>} />
          ) : (
            <EmptyState icon={FileText} title="Application not submitted yet" description="Reopen your draft with your tracking ID and the email you entered, then complete and submit it." action={<Button asChild><Link href={`/apply/resume?tid=${encodeURIComponent(a.tracking_id)}`}>Resume application</Link></Button>} />
          )
        ) : (
          <>
            <StatusTimeline steps={STATUS_FLOW.map((s) => ({ key: s, label: STEP_LABELS[s], icon: STEP_ICONS[s] }))} current={current} failed={terminal} />
            {terminal ? <div className="mt-4 flex items-center gap-2 rounded-xl bg-destructive/10 p-3 text-sm font-semibold text-destructive"><XCircle className="h-4 w-4" /> Application {a.status.toLowerCase()}. {remarks.at(-1)?.text ? `Reason: ${remarks.at(-1)?.text}` : ""}</div> : null}
          </>
        )}
      </div>

      {/* Fee card */}
      {(a.status === "SHORTLISTED" || paid) && fee ? (
        <div className={cn("overflow-hidden rounded-2xl border", paid ? "border-green/40" : "border-gold/60")}>
          <div className={cn("flex items-center gap-3 px-5 py-3 text-white", paid ? "bg-green" : "ssu-gradient")}>
            <Wallet className="h-5 w-5 text-gold-light" />
            <div className="font-semibold">{paid ? "Admission fee paid" : "Pay your admission fee to confirm your seat"}</div>
            {invoice?.due_at && !paid ? <div className="ml-auto text-xs">Due {fmtDate(invoice.due_at)}</div> : null}
          </div>
          <div className="grid gap-4 bg-card p-5 md:grid-cols-[1fr_auto]">
            <ul className="divide-y text-sm">
              {fee.lines.map((l) => (
                <li key={l.name} className="flex justify-between py-1.5"><span>{l.name}</span><span className="font-semibold">{inr(l.amount)}</span></li>
              ))}
              <li className="flex justify-between py-2 text-base font-bold"><span>{fee.label} total</span><span className="text-maroon">{inr(invoice?.amount ?? fee.amount)}</span></li>
            </ul>
            <div className="flex flex-col items-stretch justify-center gap-2 md:w-56">
              {paid && payment ? (
                <>
                  <div className="rounded-xl bg-green/10 p-3 text-center text-xs"><CheckCircle2 className="mx-auto mb-1 h-5 w-5 text-green" />Receipt <strong>{payment.receipt_no}</strong><br />{fmtDateTime(invoice?.paid_at ?? payment.created_at)}</div>
                  <Button asChild variant="outline"><a href={`/api/receipts/${payment.id}`} target="_blank" rel="noreferrer"><Download /> Download receipt</a></Button>
                </>
              ) : (
                <form action={payNow}>
                  <input type="hidden" name="trackingId" value={a.tracking_id} />
                  <Button type="submit" variant="gold" size="lg" className="w-full"><Wallet /> Pay now</Button>
                  <p className="mt-2 text-center text-[11px] text-muted-foreground">Secure checkout · UPI, cards, net banking</p>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Documents */}
      <Section title="Documents" description="Status of each uploaded document.">
        {documents.length === 0 ? (
          <EmptyState icon={FileText} title="No documents uploaded" />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {documents.map((d) => {
              const meta = { label: docLabel(d.type) };
              const st = d.verification_status;
              const Icon = st === "accepted" ? CheckCircle2 : st === "rejected" ? XCircle : st === "reupload_requested" ? RefreshCw : Clock;
              const tone = st === "accepted" ? "text-green bg-green/10" : st === "rejected" ? "text-destructive bg-destructive/10" : st === "reupload_requested" ? "text-ink bg-gold/20" : "text-muted-foreground bg-muted";
              return (
                <li key={d.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                  <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", tone)}><Icon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{meta?.label ?? d.type}</div>
                    <div className="truncate text-xs text-muted-foreground">{st.replace(/_/g, " ")}{d.remark ? ` · ${d.remark}` : ""}</div>
                  </div>
                  {st === "reupload_requested" || st === "rejected" ? <ReuploadButton trackingId={a.tracking_id} type={d.type} label={meta?.label ?? d.type} /> : null}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {/* Remarks / history */}
      <Section title="History & remarks">
        {transitions.length === 0 && remarks.length === 0 ? (
          <EmptyState icon={MessageSquareText} title="No updates yet" description="You will be notified by SMS, email and here when the OL Cell reviews your application." />
        ) : (
          <ol className="relative ml-3 space-y-4 border-l pl-5">
            {[...transitions].reverse().map((t, i) => (
              <li key={i} className="relative">
                <span className={cn("absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-card", ["REJECTED", "WITHDRAWN"].includes(t.to_status) ? "bg-destructive" : "bg-green")} />
                <div className="text-sm font-semibold">{t.to_status.replace(/_/g, " ")}</div>
                {t.reason ? <div className="text-sm text-muted-foreground">{t.reason}</div> : null}
                <div className="text-xs text-muted-foreground">{fmtDateTime(t.created_at)}</div>
              </li>
            ))}
            {remarks.filter((r) => r.text && !transitions.some((t) => t.reason === r.text)).reverse().map((r, i) => (
              <li key={"r" + i} className="relative">
                <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-gold ring-4 ring-card" />
                <div className="flex items-center gap-1 text-sm"><AlertTriangle className="h-3.5 w-3.5 text-ink" /> {r.text}</div>
                <div className="text-xs text-muted-foreground">{fmtDateTime(r.at)}</div>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
