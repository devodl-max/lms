import { Wallet, Receipt, CreditCard, Download, RotateCcw, CalendarClock, CheckCircle2, AlertTriangle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState, Section, Table, THead, TBody, TR, TH, TD, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Textarea, Input, Field } from "@/components/ui/input";
import { inr, fmtDate, fmtDateTime, cn } from "@/lib/utils";
import { getStudentContext, asArray, asRecord } from "../_lib/data";
import { SubmitButton } from "../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../_components/misc";
import { Countdown } from "../_components/countdown";
import { payInvoice, requestRefund } from "./actions";

type Instalment = { no?: number; label?: string; amount?: number; semester?: number; due_days?: number; due_date?: string };
const ERRORS: Record<string, string> = { refund_reason: "Add a short reason for the refund request.", refund_open: "You already have a refund request open for this payment.", refund_none: "Nothing left to refund on this payment.", refund_invalid: "That payment cannot be refunded.", notdue: "That invoice is not payable.", gateway: "Payment gateway unavailable. Try again later.", config: "Payments are not configured on this server.", readonly: "Your account is read-only." };

export default async function FeesPage({ searchParams }: PageProps<"/student/fees">) {
  const sp = await searchParams;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: invoices }, { data: payments }, { data: refunds }, { data: heads }] = await Promise.all([
    supabase.from("invoices").select("*").eq("student_id", user.id).order("created_at", { ascending: false }),
    supabase.from("payments").select("*").eq("student_id", user.id).order("created_at", { ascending: false }),
    supabase.from("refunds").select("*").eq("student_id", user.id).order("created_at", { ascending: false }),
    enrolment ? supabase.from("fee_heads").select("*").eq("program_id", enrolment.program_id).order("instalment_no") : Promise.resolve({ data: [] as never[] }),
  ]);
  const due = (invoices ?? []).filter((i) => ["due", "overdue"].includes(i.status));
  const dueTotal = due.reduce((a, i) => a + Number(i.amount), 0);
  const paidTotal = (payments ?? []).filter((p) => p.status === "captured").reduce((a, p) => a + Number(p.amount), 0);
  const nextDue = due.map((i) => i.due_at).filter(Boolean).sort()[0] ?? null;
  const fee = asRecord<{ currency?: string; instalments?: Instalment[]; total?: number }>(enrolment?.program?.fee_structure, {});
  const schedule: Instalment[] = asArray<Instalment>(fee.instalments).length ? asArray<Instalment>(fee.instalments) : (heads ?? []).map((h) => ({ no: h.instalment_no ?? 1, label: h.name, amount: Number(h.amount), semester: h.semester ?? undefined, due_days: h.due_days ?? undefined }));
  const batchStart = enrolment?.batch?.start_date ? new Date(enrolment.batch.start_date) : null;
  const invByNo = new Map((invoices ?? []).map((i) => [i.invoice_no, i] as const));
  const paidInvoiceIds = new Set((invoices ?? []).filter((i) => i.status === "paid").map((i) => i.id));
  const refundFor = new Map((refunds ?? []).map((r) => [r.payment_id, r] as const));
  const err = typeof sp.error === "string" ? ERRORS[sp.error] : null;
  const paidFlag = sp.paid === "1";
  const refundFlag = sp.refund === "1";

  return (
    <div>
      <PageHeader title="Fees & receipts" subtitle={`${enrolment?.program?.name ?? ""} · fee ledger, instalments, receipts and refunds`} icon={Wallet} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      {err ? <div role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive">{err}</div> : null}
      {refundFlag ? <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-green/30 bg-green/10 px-4 py-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Refund request sent to the accounts office. You will be notified when it is reviewed.</div> : null}
      {paidFlag ? <div className="mb-4 flex items-center gap-2 rounded-xl border border-green/30 bg-green/10 px-4 py-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Payment received. Your receipt is ready below.</div> : null}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Outstanding" value={dueTotal ? inr(dueTotal) : "No dues"} hint={nextDue ? `Next due ${fmtDate(nextDue)}` : "All clear"} icon={dueTotal ? AlertTriangle : CheckCircle2} tone={dueTotal ? "gold" : "green"} />
        <StatCard label="Paid to date" value={inr(paidTotal)} hint={`${(payments ?? []).filter((p) => p.status === "captured").length} payments`} icon={Receipt} tone="maroon" />
        <StatCard label="Programme fee" value={fee.total ? inr(fee.total) : inr(schedule.reduce((a, s) => a + Number(s.amount ?? 0), 0))} hint={`${schedule.length} instalment${schedule.length === 1 ? "" : "s"}`} icon={CalendarClock} tone="muted" />
      </div>

      {/* Due invoices — big pay tiles */}
      <Section title="Pay now" description="Secure checkout via the payment gateway. Receipts are generated instantly.">
        {due.length === 0 ? <EmptyState icon={CheckCircle2} title="Nothing to pay" description="You have no outstanding invoices." className="py-8" /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {due.map((i) => (
              <div key={i.id} className={cn("ssu-card flex items-center gap-4 p-4", i.status === "overdue" && "border-destructive/40")}>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-ink"><CreditCard className="h-6 w-6" /></div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{i.description ?? "Fee invoice"}</div>
                  <div className="text-xs text-muted-foreground">{i.invoice_no}{i.due_at ? ` · due ${fmtDate(i.due_at)}` : ""}</div>
                  <div className="mt-1 flex items-center gap-2"><span className="text-xl font-bold">{inr(i.amount)}</span>{i.due_at ? <Countdown to={i.due_at} /> : null}</div>
                </div>
                {!readOnly ? <form action={payInvoice}><input type="hidden" name="invoice_id" value={i.id} /><SubmitButton variant="gold" size="lg"><CreditCard /> Pay now</SubmitButton></form> : null}
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Fee ledger">
            {(invoices ?? []).length === 0 ? <EmptyState icon={Wallet} title="No invoices yet" className="py-8" /> : (
              <Table>
                <THead><TR><TH>Invoice</TH><TH>Description</TH><TH className="text-right">Amount</TH><TH>Due</TH><TH>Status</TH></TR></THead>
                <TBody>
                  {(invoices ?? []).map((i) => (
                    <TR key={i.id}><TD className="font-mono text-xs">{i.invoice_no}</TD><TD>{i.description ?? "—"}</TD><TD className="text-right font-semibold">{inr(i.amount)}</TD><TD className="text-xs">{fmtDate(i.due_at)}</TD><TD><StatusBadge status={i.status} /></TD></TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Section>
          <Section title="Payments & receipts">
            {(payments ?? []).length === 0 ? <EmptyState icon={Receipt} title="No payments yet" className="py-8" /> : (
              <div className="space-y-2">
                {(payments ?? []).map((p) => {
                  const r = refundFor.get(p.id);
                  return (
                    <div key={p.id} className="rounded-2xl border bg-card p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", p.status === "captured" ? "bg-green/10 text-green" : p.status === "failed" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}><Receipt className="h-5 w-5" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{inr(p.amount)} <StatusBadge status={p.status} />{p.receipt_no ? <Pill tone="maroon">{p.receipt_no}</Pill> : null}</div>
                          <div className="text-xs text-muted-foreground">{fmtDateTime(p.created_at)} · {p.gateway} · {p.payment_id ?? p.order_id ?? ""}</div>
                        </div>
                        {p.status === "captured" ? <LinkButton href={`/api/receipts/${p.id}`} size="sm" variant="outline"><Download /> Receipt</LinkButton> : null}
                        {p.status === "created" && !readOnly ? <LinkButton href={`/student/fees/mock-checkout?order=${encodeURIComponent(p.order_id ?? "")}`} size="sm" variant="gold">Resume payment</LinkButton> : null}
                      </div>
                      {p.status === "captured" && !readOnly ? (
                        r ? (
                          <div className="mt-2 flex items-center gap-2 text-xs"><RotateCcw className="h-3 w-3" /> Refund {inr(r.amount)} <StatusBadge status={r.status} /><span className="text-muted-foreground">{fmtDate(r.created_at)}</span></div>
                        ) : (
                          <details className="mt-2 text-xs">
                            <summary className="cursor-pointer text-primary underline">Request a refund</summary>
                            <form action={requestRefund} className="mt-2 grid gap-2 sm:grid-cols-[1fr_140px_auto]">
                              <input type="hidden" name="payment_id" value={p.id} />
                              <Textarea name="reason" required rows={2} placeholder="Reason for refund" maxLength={1000} aria-label="Refund reason" />
                              <Field label="Amount"><Input name="amount" type="number" min={1} max={Number(p.amount)} defaultValue={Number(p.amount)} step="1" /></Field>
                              <div className="self-end"><SubmitButton size="sm" variant="outline"><RotateCcw /> Request</SubmitButton></div>
                            </form>
                          </details>
                        )
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
        </div>
        <div>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-4 w-4 text-gold" /> Instalment schedule</CardTitle><CardDescription>From the programme fee structure.</CardDescription></CardHeader>
            <CardContent>
              {schedule.length === 0 ? <p className="text-sm text-muted-foreground">No instalment plan published for this programme.</p> : (
                <ol className="space-y-2">
                  {schedule.map((s, i) => {
                    const dueDate = s.due_date ?? (batchStart && s.due_days !== undefined ? new Date(batchStart.getTime() + s.due_days * 86400_000).toISOString() : null);
                    const inv = invByNo.get(String(s.label ?? "")) ?? (invoices ?? []).find((x) => Number(x.amount) === Number(s.amount) && (x.description ?? "").toLowerCase().includes((s.label ?? "").toLowerCase().slice(0, 12)));
                    const paid = inv ? paidInvoiceIds.has(inv.id) : false;
                    return (
                      <li key={i} className="flex items-center gap-3 rounded-xl border p-3 text-sm">
                        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", paid ? "bg-green text-white" : "bg-muted")}>{paid ? <CheckCircle2 className="h-4 w-4" /> : s.no ?? i + 1}</span>
                        <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.label ?? `Instalment ${s.no ?? i + 1}`}</div><div className="text-[11px] text-muted-foreground">{s.semester ? `Semester ${s.semester} · ` : ""}{dueDate ? `due ${fmtDate(dueDate)}` : "due on invoice"}</div></div>
                        <div className="text-right"><div className="font-semibold">{inr(s.amount)}</div>{paid ? <Pill tone="green">Paid</Pill> : inv ? <StatusBadge status={inv.status} /> : <Pill>Upcoming</Pill>}</div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
          {(refunds ?? []).length ? (
            <Card className="mt-4">
              <CardHeader><CardTitle className="text-base">Refund requests</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {(refunds ?? []).map((r) => <div key={r.id} className="flex items-center justify-between rounded-xl border p-2"><div><div className="font-medium">{inr(r.amount)}</div><div className="text-xs text-muted-foreground">{fmtDate(r.created_at)} · {r.reason}</div></div><StatusBadge status={r.status} /></div>)}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
