"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Wallet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select, Field } from "@/components/ui/input";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { inr } from "@/lib/utils";
import { saveFeeStructure } from "../actions";

type Inst = { no: number; label: string; amount: number; due_days: number; semester?: number };

export function FeeEditor({ programId, initial, semesterCount }: { programId: string; initial: { currency: string; total: number; instalments: Inst[] }; semesterCount: number }) {
  const router = useRouter();
  const [currency, setCurrency] = React.useState(initial.currency || "INR");
  const [rows, setRows] = React.useState<Inst[]>(initial.instalments.length ? initial.instalments : [{ no: 1, label: "Admission fee", amount: 0, due_days: 15, semester: 1 }]);
  const [busy, setBusy] = React.useState(false);
  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const update = (i: number, patch: Partial<Inst>) => setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const add = () => setRows((rs) => [...rs, { no: rs.length + 1, label: `Instalment ${rs.length + 1}`, amount: 0, due_days: 30 * rs.length, semester: Math.min(semesterCount || 1, rs.length + 1) }]);
  const remove = (i: number) => setRows((rs) => rs.filter((_, idx) => idx !== i).map((r, idx) => ({ ...r, no: idx + 1 })));

  async function save() {
    setBusy(true);
    try {
      const res = await saveFeeStructure({ programId, currency, instalments: rows.map((r, i) => ({ ...r, no: i + 1, amount: Number(r.amount) || 0, due_days: Number(r.due_days) || 0, semester: r.semester ? Number(r.semester) : undefined })) });
      if (res.ok) { toast.success(res.message ?? "Saved"); router.refresh(); } else toast.error(res.error);
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <div><CardTitle className="flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" /> Fee structure</CardTitle><CardDescription>Instalments drive invoices: the first is raised at shortlisting; later ones per semester. Also writes fee_heads.</CardDescription></div>
        <div className="text-right"><div className="text-xs uppercase text-muted-foreground">Total</div><div className="font-display text-2xl font-bold text-primary">{currency === "INR" ? inr(total) : `${currency} ${total.toLocaleString()}`}</div></div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Currency"><Select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-9 w-28"><option>INR</option><option>USD</option></Select></Field>
          <Button type="button" variant="outline" size="sm" onClick={add}><Plus /> Add instalment</Button>
        </div>
        <Table>
          <THead><TR><TH>#</TH><TH>Label</TH><TH>Amount</TH><TH>Due (days after trigger)</TH><TH>Semester</TH><TH /></TR></THead>
          <TBody>
            {rows.map((r, i) => (
              <TR key={i}>
                <TD className="font-semibold">{i + 1}</TD>
                <TD><Input value={r.label} onChange={(e) => update(i, { label: e.target.value })} aria-label="Instalment label" className="h-9" /></TD>
                <TD><Input type="number" min={0} value={r.amount} onChange={(e) => update(i, { amount: Number(e.target.value) })} aria-label="Amount" className="h-9 w-32" /></TD>
                <TD><Input type="number" min={0} value={r.due_days} onChange={(e) => update(i, { due_days: Number(e.target.value) })} aria-label="Due days" className="h-9 w-24" /></TD>
                <TD><Select value={r.semester ?? ""} onChange={(e) => update(i, { semester: e.target.value ? Number(e.target.value) : undefined })} aria-label="Semester" className="h-9 w-24"><option value="">—</option>{Array.from({ length: semesterCount || 1 }, (_, k) => <option key={k} value={k + 1}>Sem {k + 1}</option>)}</Select></TD>
                <TD><Button type="button" variant="ghost" size="icon-sm" aria-label="Remove instalment" onClick={() => remove(i)} disabled={rows.length === 1}><Trash2 className="text-destructive" /></Button></TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <Button type="button" variant="gold" onClick={save} loading={busy}>Save fee structure</Button>
      </CardContent>
    </Card>
  );
}
