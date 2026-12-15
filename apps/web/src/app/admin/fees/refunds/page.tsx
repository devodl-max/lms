import Link from "next/link";
import { Undo2, Check, X, Banknote } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Select, Textarea, Field } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { fmtDateTime, inr } from "@/lib/utils";
import { adminCtx, pageRange, profilesMap, spStr } from "../../_components/p2-lib";
import { ActionButton, ActionDialog, FilterBar, Pager } from "../../_components/p2-client";
import { approveRefund, processRefund, rejectRefund } from "../actions";

export default async function RefundsPage({ searchParams }: PageProps<"/admin/fees/refunds">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const status = spStr(sp, "status");
  const { page, pageSize, from, to } = pageRange(sp, 25);
  let query = admin.from("refunds").select("*, payments(receipt_no, amount, gateway, invoice_id)", { count: "exact" });
  if (status) query = query.eq("status", status);
  const { data: refunds, count } = await query.order("created_at", { ascending: false }).range(from, to);
  const profiles = await profilesMap(admin, (refunds ?? []).flatMap((r) => [r.student_id, r.approver_id]));
  const { data: all } = await admin.from("refunds").select("status, amount").limit(10000);
  const tally = (all ?? []).reduce<Record<string, { n: number; sum: number }>>((a, r) => ({ ...a, [r.status]: { n: (a[r.status]?.n ?? 0) + 1, sum: (a[r.status]?.sum ?? 0) + Number(r.amount) } }), {});
  return (
    <div>
      <PageHeader title="Refund workflow" crumbs={[{ label: "Fees", href: "/admin/fees" }, { label: "Refunds" }]} icon={Undo2} subtitle="Request → Approve → Process (payment gateway refund) or Reject with reason. Every step is audited and the student is notified." />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Requested" value={tally.requested?.n ?? 0} tone="gold" hint={inr(tally.requested?.sum ?? 0)} />
        <StatCard label="Approved (to process)" value={tally.approved?.n ?? 0} tone="maroon" hint={inr(tally.approved?.sum ?? 0)} />
        <StatCard label="Processed" value={tally.processed?.n ?? 0} tone="green" hint={inr(tally.processed?.sum ?? 0)} />
        <StatCard label="Rejected" value={tally.rejected?.n ?? 0} tone="muted" />
      </div>
      <FilterBar>
        <Select name="status" defaultValue={status} className="w-40" aria-label="Status"><option value="">All statuses</option>{["requested", "approved", "processed", "rejected"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
      </FilterBar>
      {!refunds?.length ? <EmptyState icon={Undo2} title="No refund requests" description="Students raise refund requests from their fee page; admins can raise one from Payments." /> : (
        <>
          <Table>
            <THead><TR><TH>Student</TH><TH>Payment</TH><TH className="text-right">Amount</TH><TH>Reason</TH><TH>Status</TH><TH>Approver</TH><TH>Gateway ref</TH><TH>Requested</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {refunds.map((r) => {
                const pay = r.payments as unknown as { receipt_no: string | null; amount: number; gateway: string } | null;
                return (
                  <TR key={r.id}>
                    <TD><Link href={`/admin/fees/students/${r.student_id}`} className="font-medium text-primary hover:underline">{profiles.get(r.student_id)?.full_name ?? "—"}</Link></TD>
                    <TD className="text-xs"><span className="font-mono">{pay?.receipt_no ?? "—"}</span><div className="text-muted-foreground">{pay?.gateway} · {inr(pay?.amount)}</div></TD>
                    <TD className="text-right font-semibold">{inr(r.amount)}</TD>
                    <TD className="max-w-xs whitespace-pre-line text-xs">{r.reason}</TD>
                    <TD><StatusBadge status={r.status} /></TD>
                    <TD className="text-xs">{r.approver_id ? profiles.get(r.approver_id)?.full_name : "—"}</TD>
                    <TD className="font-mono text-[10px]">{r.gateway_refund_id ?? "—"}</TD>
                    <TD className="text-xs">{fmtDateTime(r.created_at)}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        {r.status === "requested" ? <ActionButton size="sm" variant="success" icon={Check} action={approveRefund.bind(null, r.id)}>Approve</ActionButton> : null}
                        {r.status === "approved" ? <ActionButton size="sm" variant="gold" icon={Banknote} confirm="Send the refund to the payment gateway now?" action={processRefund.bind(null, r.id)}>Process</ActionButton> : null}
                        {["requested", "approved"].includes(r.status) ? (
                          <ActionDialog title="Reject refund" trigger={<Button size="sm" variant="ghost" aria-label="Reject"><X /> Reject</Button>} action={rejectRefund.bind(null, r.id)} submitLabel="Reject" variant="destructive">
                            <Field label="Reason" required><Textarea name="reason" required /></Field>
                          </ActionDialog>
                        ) : null}
                      </div>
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
