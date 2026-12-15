import Link from "next/link";
import { CreditCard, Undo2 } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { fmtDateTime, inr, safeSearch } from "@/lib/utils";
import { adminCtx, pageRange, profilesMap, spStr } from "../../_components/p2-lib";
import { ActionDialog, FilterBar, Pager } from "../../_components/p2-client";
import { createRefundRequest } from "../actions";

export default async function PaymentsPage({ searchParams }: PageProps<"/admin/fees/payments">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const status = spStr(sp, "status");
  const gateway = spStr(sp, "gateway");
  const q = safeSearch(spStr(sp, "q"));
  const { page, pageSize, from, to } = pageRange(sp, 25);
  let query = admin.from("payments").select("*, invoices(invoice_no, description)", { count: "exact" });
  if (status) query = query.eq("status", status);
  if (gateway) query = query.eq("gateway", gateway);
  if (q) query = query.or(`receipt_no.ilike.%${q}%,payment_id.ilike.%${q}%,order_id.ilike.%${q}%`);
  const { data: payments, count } = await query.order("created_at", { ascending: false }).range(from, to);
  const profiles = await profilesMap(admin, (payments ?? []).map((p) => p.student_id));
  return (
    <div>
      <PageHeader title="Payments" crumbs={[{ label: "Fees", href: "/admin/fees" }, { label: "Payments" }]} icon={CreditCard} subtitle="Gateway and offline payments with receipts. Raise refunds from a captured payment." />
      <FilterBar>
        <Input name="q" placeholder="Receipt / payment / order id" defaultValue={q} className="w-56" aria-label="Search" />
        <Select name="status" defaultValue={status} className="w-36" aria-label="Status"><option value="">All statuses</option>{["created", "captured", "failed"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Select name="gateway" defaultValue={gateway} className="w-36" aria-label="Gateway"><option value="">All gateways</option>{["razorpay", "mock", "offline"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
      </FilterBar>
      {!payments?.length ? <EmptyState icon={CreditCard} title="No payments" description="Payments appear after checkout webhooks or offline receipts." /> : (
        <>
          <Table>
            <THead><TR><TH>Receipt</TH><TH>Student</TH><TH>Invoice</TH><TH>Gateway</TH><TH>Reference</TH><TH className="text-right">Amount</TH><TH>Status</TH><TH>Date</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {payments.map((p) => {
                const inv = p.invoices as unknown as { invoice_no: string; description: string | null } | null;
                const prof = profiles.get(p.student_id);
                return (
                  <TR key={p.id}>
                    <TD className="font-mono text-xs">{p.receipt_no ?? "—"}{p.receipt_pdf_ref ? <Link className="ml-1 text-primary hover:underline" href={`/api/admin/certificates/file?bucket=receipts&path=${encodeURIComponent(p.receipt_pdf_ref)}`}>PDF</Link> : null}</TD>
                    <TD><Link href={`/admin/fees/students/${p.student_id}`} className="font-medium text-primary hover:underline">{prof?.full_name ?? "—"}</Link></TD>
                    <TD className="text-xs"><span className="font-mono">{inv?.invoice_no}</span><div className="max-w-[12rem] truncate text-muted-foreground">{inv?.description}</div></TD>
                    <TD>{p.gateway}</TD>
                    <TD className="font-mono text-[10px]">{p.payment_id ?? p.order_id ?? "—"}</TD>
                    <TD className="text-right font-semibold">{inr(p.amount)}</TD>
                    <TD><StatusBadge status={p.status} /></TD>
                    <TD className="text-xs">{fmtDateTime(p.created_at)}</TD>
                    <TD className="text-right">
                      {p.status === "captured" ? (
                        <ActionDialog title="Raise refund request" description={`Payment ${p.receipt_no ?? p.id.slice(0, 8)} · ${inr(p.amount)}`} trigger={<Button size="sm" variant="outline"><Undo2 /> Refund</Button>} action={createRefundRequest} submitLabel="Raise request">
                          <input type="hidden" name="payment_id" value={p.id} />
                          <Field label="Amount" required><Input type="number" name="amount" step="1" min={1} max={Number(p.amount)} defaultValue={Number(p.amount)} required /></Field>
                          <Field label="Reason" required><Textarea name="reason" required placeholder="Withdrawal within cooling-off period / duplicate payment / …" /></Field>
                        </ActionDialog>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pager page={page} pageSize={pageSize} total={count ?? 0} />
        </>
      )}
    </div>
  );
}
