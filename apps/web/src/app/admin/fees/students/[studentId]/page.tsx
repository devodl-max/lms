import Link from "next/link";
import { notFound } from "next/navigation";
import { Wallet, ArrowDownCircle, ArrowUpCircle, Undo2, Receipt } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime, inr } from "@/lib/utils";
import { adminCtx } from "../../../_components/p2-lib";
import { ActionDialog } from "../../../_components/p2-client";
import { markPaidOffline } from "../../actions";

type Entry = { at: string; kind: "invoice" | "payment" | "refund"; ref: string; desc: string; debit: number; credit: number; status: string; link?: string };

export default async function StudentLedgerPage({ params }: PageProps<"/admin/fees/students/[studentId]">) {
  const { studentId } = await params;
  const { admin } = await adminCtx();
  const { data: prof } = await admin.from("profiles").select("id, full_name, email, mobile, photo_url").eq("id", studentId).maybeSingle();
  if (!prof) notFound();
  const [{ data: enrols }, { data: invoices }, { data: payments }, { data: refunds }] = await Promise.all([
    admin.from("enrolments").select("id, enrolment_id, status, programs(code), batches(intake_label)").eq("student_id", studentId),
    admin.from("invoices").select("*").eq("student_id", studentId).order("created_at"),
    admin.from("payments").select("*").eq("student_id", studentId).order("created_at"),
    admin.from("refunds").select("*").eq("student_id", studentId).order("created_at"),
  ]);
  const entries: Entry[] = [
    ...(invoices ?? []).filter((i) => i.status !== "cancelled").map<Entry>((i) => ({ at: i.created_at, kind: "invoice", ref: i.invoice_no, desc: i.description ?? "Invoice", debit: Number(i.amount), credit: 0, status: i.status })),
    ...(payments ?? []).filter((p) => p.status === "captured").map<Entry>((p) => ({ at: p.created_at, kind: "payment", ref: p.receipt_no ?? p.payment_id ?? p.id.slice(0, 8), desc: `Payment via ${p.gateway}`, debit: 0, credit: Number(p.amount), status: p.status, link: p.receipt_pdf_ref ? `/api/admin/certificates/file?bucket=receipts&path=${encodeURIComponent(p.receipt_pdf_ref)}` : undefined })),
    ...(refunds ?? []).filter((r) => r.status === "processed").map<Entry>((r) => ({ at: r.updated_at, kind: "refund", ref: r.gateway_refund_id ?? r.id.slice(0, 8), desc: `Refund: ${r.reason ?? ""}`.slice(0, 80), debit: Number(r.amount), credit: 0, status: r.status })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  let running = 0;
  const ledger = entries.map((e) => { running += e.debit - e.credit; return { ...e, balance: running }; });
  const invoiced = (invoices ?? []).filter((i) => i.status !== "cancelled").reduce((a, i) => a + Number(i.amount), 0);
  const paid = (payments ?? []).filter((p) => p.status === "captured").reduce((a, p) => a + Number(p.amount), 0);
  const refunded = (refunds ?? []).filter((r) => r.status === "processed").reduce((a, r) => a + Number(r.amount), 0);
  const due = (invoices ?? []).filter((i) => ["due", "overdue"].includes(i.status)).reduce((a, i) => a + Number(i.amount), 0);

  return (
    <div>
      <PageHeader title={prof.full_name} crumbs={[{ label: "Fees", href: "/admin/fees" }, { label: "Student ledger" }]} icon={Wallet}
        subtitle={`${prof.email ?? ""} · ${prof.mobile ?? ""} · ${(enrols ?? []).map((e) => `${e.enrolment_id} (${(e.programs as unknown as { code: string })?.code} ${(e.batches as unknown as { intake_label: string })?.intake_label})`).join(", ") || "no enrolment"}`}
        actions={<Button asChild variant="outline"><Link href={`/admin/students?q=${encodeURIComponent(prof.email ?? prof.full_name)}`}>Student profile</Link></Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Invoiced" value={inr(invoiced)} icon={ArrowUpCircle} />
        <StatCard label="Paid" value={inr(paid)} icon={ArrowDownCircle} tone="green" />
        <StatCard label="Refunded" value={inr(refunded)} icon={Undo2} tone="muted" />
        <StatCard label="Outstanding" value={inr(due)} icon={Wallet} tone={due > 0 ? "maroon" : "green"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title="Running ledger" description="Debits = invoices and refunds; credits = captured payments.">
            {!ledger.length ? <EmptyState icon={Wallet} title="No ledger entries" /> : (
              <Table>
                <THead><TR><TH>Date</TH><TH>Type</TH><TH>Reference</TH><TH>Description</TH><TH className="text-right">Debit</TH><TH className="text-right">Credit</TH><TH className="text-right">Balance</TH></TR></THead>
                <TBody>
                  {ledger.map((e, i) => (
                    <TR key={i}>
                      <TD className="text-xs">{fmtDate(e.at)}</TD>
                      <TD><StatusBadge status={e.kind} /></TD>
                      <TD className="font-mono text-xs">{e.link ? <Link href={e.link} className="text-primary hover:underline">{e.ref}</Link> : e.ref}</TD>
                      <TD className="max-w-xs truncate text-xs">{e.desc}</TD>
                      <TD className="text-right">{e.debit ? inr(e.debit) : ""}</TD>
                      <TD className="text-right text-green">{e.credit ? inr(e.credit) : ""}</TD>
                      <TD className={`text-right font-semibold ${e.balance > 0 ? "text-destructive" : ""}`}>{inr(e.balance)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Section>
        </div>
        <div className="space-y-6">
          <div className="ssu-card flex items-center gap-3 p-4"><Avatar src={prof.photo_url} name={prof.full_name} size="lg" /><div><div className="font-semibold">{prof.full_name}</div><div className="text-xs text-muted-foreground">{prof.email}</div><div className="text-xs text-muted-foreground">{prof.mobile}</div></div></div>
          <Section title="Invoices">
            {!invoices?.length ? <EmptyState icon={Receipt} title="No invoices" className="py-6" /> : (
              <div className="space-y-2">
                {invoices.map((i) => (
                  <div key={i.id} className="flex items-center justify-between rounded-lg border bg-card p-3 text-sm">
                    <div><div className="font-mono text-xs">{i.invoice_no}</div><div className="text-xs text-muted-foreground">{i.description} · due {fmtDate(i.due_at)}</div></div>
                    <div className="flex items-center gap-2"><span className="font-semibold">{inr(i.amount)}</span><StatusBadge status={i.status} />
                      {["due", "overdue"].includes(i.status) ? (
                        <ActionDialog title={`Mark ${i.invoice_no} paid`} trigger={<Button size="sm" variant="outline">Mark paid</Button>} action={markPaidOffline.bind(null, i.id)} submitLabel="Record">
                          <Field label="Mode" required><Select name="mode" defaultValue="neft">{["cash", "dd", "neft", "upi", "cheque", "other"].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</Select></Field>
                          <Field label="Reference"><Input name="reference" /></Field>
                          <Field label="Paid on"><Input type="datetime-local" name="paid_at" /></Field>
                          <Field label="Note"><Textarea name="note" /></Field>
                        </ActionDialog>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
          <Section title="Refunds">
            {!refunds?.length ? <EmptyState icon={Undo2} title="No refunds" className="py-6" /> : (
              <div className="space-y-2">{refunds.map((r) => <div key={r.id} className="flex items-center justify-between rounded-lg border bg-card p-3 text-sm"><div className="text-xs">{fmtDateTime(r.created_at)}<div className="text-muted-foreground">{r.reason}</div></div><div className="flex items-center gap-2"><span className="font-semibold">{inr(r.amount)}</span><StatusBadge status={r.status} /></div></div>)}</div>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
