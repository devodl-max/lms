import Link from "next/link";
import { Wallet, Plus, Receipt, Ban, IndianRupee, AlertTriangle, Clock, Undo2, CreditCard, Layers } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { fmtDate, fmtDateTime, inr, safeSearch } from "@/lib/utils";
import { adminCtx, pageRange, profilesMap, spStr } from "../_components/p2-lib";
import { ActionButton, ActionDialog, FilterBar, Pager } from "../_components/p2-client";
import { SimpleBars } from "../_components/p2-charts";
import { StudentSearch } from "../_components/p2-student-search";
import { createInvoice, cancelInvoice, markPaidOffline } from "./actions";
import { raiseInstalmentForBatch } from "./instalments-actions";

export default async function FeesPage({ searchParams }: PageProps<"/admin/fees">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const status = spStr(sp, "status");
  const program = spStr(sp, "program");
  const batch = spStr(sp, "batch");
  const q = safeSearch(spStr(sp, "q"));
  const { page, pageSize, from, to } = pageRange(sp, 25);

  const [{ data: programs }, { data: allBatches }, { data: batches }] = await Promise.all([
    admin.from("programs").select("id, code").order("code"),
    admin.from("batches").select("id, intake_label, status, program:programs(code)").neq("status", "completed").order("start_date", { ascending: false }),
    program ? admin.from("batches").select("id, intake_label").eq("program_id", program).order("start_date", { ascending: false }) : Promise.resolve({ data: [] as { id: string; intake_label: string }[] }),
  ]);

  // Scope by program/batch via enrolments
  let enrolFilter: string[] | null = null;
  if (program || batch) {
    let eq = admin.from("enrolments").select("id");
    if (program) eq = eq.eq("program_id", program);
    if (batch) eq = eq.eq("batch_id", batch);
    enrolFilter = ((await eq.limit(5000)).data ?? []).map((e) => e.id);
  }
  let query = admin.from("invoices").select("*", { count: "exact" });
  if (status) query = query.eq("status", status);
  if (enrolFilter) query = query.in("enrolment_id", enrolFilter.length ? enrolFilter : ["00000000-0000-0000-0000-000000000000"]);
  if (q) query = query.or(`invoice_no.ilike.%${q}%,description.ilike.%${q}%`);
  const { data: invoices, count } = await query.order("created_at", { ascending: false }).range(from, to);
  const profiles = await profilesMap(admin, (invoices ?? []).map((i) => i.student_id));

  // Summary cards + 12-month chart
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const yearAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1).toISOString();
  const [{ data: paid12 }, { data: outstanding }, { count: overdueCount }] = await Promise.all([
    admin.from("payments").select("amount, created_at").eq("status", "captured").gte("created_at", yearAgo).limit(10000),
    admin.from("invoices").select("amount").in("status", ["due", "overdue"]).limit(10000),
    admin.from("invoices").select("id", { count: "exact", head: true }).in("status", ["due", "overdue"]).lt("due_at", now.toISOString()),
  ]);
  const collectedMonth = (paid12 ?? []).filter((p) => p.created_at >= monthStart).reduce((a, p) => a + Number(p.amount), 0);
  const outstandingSum = (outstanding ?? []).reduce((a, i) => a + Number(i.amount), 0);
  const months: { label: string; value: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push({ label: d.toLocaleString("en-IN", { month: "short" }), value: (paid12 ?? []).filter((p) => p.created_at.startsWith(key)).reduce((a, p) => a + Number(p.amount), 0) });
  }

  return (
    <div>
      <PageHeader title="Fees & Refunds" subtitle="Invoices, offline payments with receipts, refunds and per-student ledgers." icon={Wallet}
        actions={<>
          <Button asChild variant="outline"><Link href="/admin/fees/payments"><CreditCard /> Payments</Link></Button>
          <Button asChild variant="outline"><Link href="/admin/fees/refunds"><Undo2 /> Refunds</Link></Button>
          <ActionDialog title="Raise an instalment for a batch" description="Creates the instalment invoice (amount from the programme fee structure) for every enrolled student in the batch and notifies them. Students already invoiced for it are skipped." trigger={<Button variant="outline"><Layers /> Batch instalment</Button>} action={raiseInstalmentForBatch} submitLabel="Raise invoices">
            <Field label="Batch" required><Select name="batch_id" required defaultValue="">{[<option key="" value="" disabled>Choose a batch</option>, ...((allBatches ?? []) as unknown as { id: string; intake_label: string; program: { code?: string } | null }[]).map((b) => <option key={b.id} value={b.id}>{(b.program as { code?: string } | null)?.code} · {b.intake_label}</option>)]}</Select></Field>
            <Field label="Instalment number" required hint="As defined in Admin → Programs → Fee structure"><Input type="number" name="instalment_no" min={1} defaultValue={2} required /></Field>
            <Field label="Due date" required><Input type="date" name="due_at" required /></Field>
          </ActionDialog>
          <ActionDialog title="Create invoice" description="The student is notified (fee_due) on all channels." trigger={<Button variant="gold"><Plus /> New invoice</Button>} action={createInvoice} submitLabel="Create & notify">
            <StudentSearch required />
            <Field label="Description" required><Input name="description" placeholder="Semester 2 tuition fee — instalment 1" required /></Field>
            <Field label="Line items" hint="One per line: Label | amount" required><Textarea name="items" placeholder={"Tuition fee | 25000\nExam fee | 1500"} required /></Field>
            <Field label="Due date" required><Input type="date" name="due_at" required /></Field>
          </ActionDialog>
        </>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Collected this month" value={inr(collectedMonth)} icon={IndianRupee} tone="green" />
        <StatCard label="Outstanding" value={inr(outstandingSum)} icon={Clock} tone="gold" hint={`${outstanding?.length ?? 0} open invoices`} />
        <StatCard label="Overdue invoices" value={overdueCount ?? 0} icon={AlertTriangle} tone={overdueCount ? "maroon" : "muted"} />
      </div>
      <Card className="mb-6">
        <CardHeader><CardTitle>Monthly collections</CardTitle><CardDescription>Captured payments, last 12 months</CardDescription></CardHeader>
        <CardContent><SimpleBars data={months} valueLabel="Collected" format="inr" /></CardContent>
      </Card>
      <FilterBar>
        <Input name="q" placeholder="Invoice no / description" defaultValue={q} className="w-56" aria-label="Search" />
        <Select name="status" defaultValue={status} className="w-36" aria-label="Status"><option value="">All statuses</option>{["due", "overdue", "paid", "cancelled", "refunded"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Select name="program" defaultValue={program} className="w-36" aria-label="Program"><option value="">All programs</option>{(programs ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</Select>
        <Select name="batch" defaultValue={batch} className="w-40" aria-label="Batch" disabled={!program}><option value="">All batches</option>{(batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.intake_label}</option>)}</Select>
      </FilterBar>
      {!invoices?.length ? <EmptyState icon={Wallet} title="No invoices" description="Create an invoice for a student, or adjust the filters." /> : (
        <>
          <Table>
            <THead><TR><TH>Invoice</TH><TH>Student</TH><TH>Description</TH><TH className="text-right">Amount</TH><TH>Due</TH><TH>Status</TH><TH>Paid at</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {invoices.map((i) => {
                const p = profiles.get(i.student_id);
                const overdue = i.status === "due" && i.due_at && new Date(i.due_at) < now;
                return (
                  <TR key={i.id}>
                    <TD className="font-mono text-xs">{i.invoice_no}</TD>
                    <TD><Link href={`/admin/fees/students/${i.student_id}`} className="font-medium text-primary hover:underline">{p?.full_name ?? "—"}</Link><div className="text-[10px] text-muted-foreground">{p?.email}</div></TD>
                    <TD className="max-w-xs truncate text-xs">{i.description}</TD>
                    <TD className="text-right font-semibold">{inr(i.amount)}</TD>
                    <TD className="text-xs">{fmtDate(i.due_at)}</TD>
                    <TD><StatusBadge status={overdue ? "overdue" : i.status} /></TD>
                    <TD className="text-xs">{i.paid_at ? fmtDateTime(i.paid_at) : "—"}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        {["due", "overdue"].includes(i.status) ? (
                          <ActionDialog title={`Mark ${i.invoice_no} paid (offline)`} description={`${inr(i.amount)} · generates receipt SSU/RCPT/<year>/<serial> and PDF`} trigger={<Button size="sm" variant="outline"><Receipt /> Mark paid</Button>} action={markPaidOffline.bind(null, i.id)} submitLabel="Record payment">
                            <Field label="Mode" required><Select name="mode" defaultValue="neft">{["cash", "dd", "neft", "upi", "cheque", "other"].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</Select></Field>
                            <Field label="Reference (UTR / DD no.)"><Input name="reference" /></Field>
                            <Field label="Paid on"><Input type="datetime-local" name="paid_at" /></Field>
                          </ActionDialog>
                        ) : null}
                        {["due", "overdue"].includes(i.status) ? <ActionButton size="icon-sm" variant="ghost" aria-label="Cancel invoice" icon={Ban} confirm="Cancel this invoice?" action={cancelInvoice.bind(null, i.id)} /> : null}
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
