"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Award } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { saveGrading } from "../actions";

type Band = { min: number; grade: string; points: number };
const DEFAULT: Band[] = [{ min: 90, grade: "O", points: 10 }, { min: 80, grade: "A+", points: 9 }, { min: 70, grade: "A", points: 8 }, { min: 60, grade: "B+", points: 7 }, { min: 50, grade: "B", points: 6 }, { min: 40, grade: "C", points: 5 }, { min: 0, grade: "F", points: 0 }];

export function GradingEditor({ programId, initial, passPercent }: { programId: string; initial: Band[]; passPercent: number }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<Band[]>(initial.length ? initial : DEFAULT);
  const [pass, setPass] = React.useState(passPercent);
  const [busy, setBusy] = React.useState(false);
  const update = (i: number, patch: Partial<Band>) => setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  async function save() {
    setBusy(true);
    try {
      const res = await saveGrading({ programId, pass_percent: Number(pass), scheme: rows.map((r) => ({ min: Number(r.min), grade: r.grade.trim(), points: Number(r.points) })) });
      if (res.ok) { toast.success(res.message ?? "Saved"); router.refresh(); } else toast.error(res.error);
    } finally { setBusy(false); }
  }

  const sorted = [...rows].sort((a, b) => b.min - a.min);
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Award className="h-5 w-5 text-primary" /> Grading scheme</CardTitle><CardDescription>Percentage bands → letter grade → grade points (used by grade_for and SGPA).</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Pass percentage"><Input type="number" min={0} max={100} value={pass} onChange={(e) => setPass(Number(e.target.value))} className="h-9 w-28" /></Field>
          <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, { min: 0, grade: "", points: 0 }])}><Plus /> Add band</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setRows(DEFAULT)}>Reset to default</Button>
        </div>
        <Table>
          <THead><TR><TH>Min %</TH><TH>Grade</TH><TH>Points</TH><TH>Preview</TH><TH /></TR></THead>
          <TBody>
            {rows.map((r, i) => (
              <TR key={i}>
                <TD><Input type="number" min={0} max={100} value={r.min} onChange={(e) => update(i, { min: Number(e.target.value) })} aria-label="Minimum percent" className="h-9 w-24" /></TD>
                <TD><Input value={r.grade} onChange={(e) => update(i, { grade: e.target.value })} aria-label="Grade" className="h-9 w-20 uppercase" /></TD>
                <TD><Input type="number" min={0} max={10} step="0.5" value={r.points} onChange={(e) => update(i, { points: Number(e.target.value) })} aria-label="Grade points" className="h-9 w-24" /></TD>
                <TD className="text-xs text-muted-foreground">{(() => { const idx = sorted.findIndex((s) => s === r); const upper = idx > 0 ? sorted[idx - 1].min - 1 : 100; return `${r.min}–${upper}% → ${r.grade || "?"}`; })()}</TD>
                <TD><Button type="button" variant="ghost" size="icon-sm" aria-label="Remove band" onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))} disabled={rows.length <= 2}><Trash2 className="text-destructive" /></Button></TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <Button type="button" variant="gold" onClick={save} loading={busy}>Save grading scheme</Button>
      </CardContent>
    </Card>
  );
}
