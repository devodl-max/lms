"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Save, Trash2, Target, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { saveOutcomes } from "./actions";

export type Outcome = { kind: "CO" | "PO"; code: string; description: string; bloom_level: string | null };
const BLOOM = ["Remember", "Understand", "Apply", "Analyse", "Evaluate", "Create"];
const LEVEL = ["", "Low", "Medium", "High"];

export function OutcomesEditor({ subjectId, initial, initialMap }: { subjectId: string; initial: Outcome[]; initialMap: Record<string, number> }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<Outcome[]>(initial);
  const [map, setMap] = React.useState(initialMap);
  const [pending, start] = React.useTransition();
  const of = (k: "CO" | "PO") => rows.filter((r) => r.kind === k);
  const add = (kind: "CO" | "PO") => { const n = Math.max(0, ...of(kind).map((r) => Number(r.code.slice(2)))) + 1; setRows([...rows, { kind, code: `${kind}${n}`, description: "", bloom_level: kind === "CO" ? "Understand" : null }]); };
  const edit = (code: string, patch: Partial<Outcome>) => setRows(rows.map((r) => (r.code === code ? { ...r, ...patch } : r)));
  const save = () => start(async () => { const r = await saveOutcomes({ subject_id: subjectId, outcomes: [...of("CO"), ...of("PO")], map: Object.fromEntries(Object.entries(map).filter(([, v]) => v)) }); if (r.ok) { toast.success("Outcomes saved"); router.refresh(); } else toast.error(r.error); });

  const block = (kind: "CO" | "PO", title: string, hint: string, Icon: typeof Target) => (
    <section className="ssu-card p-4" aria-label={title}>
      <div className="mb-3 flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: kind === "CO" ? "var(--viz-1)" : "var(--viz-2)" }}><Icon className="h-5 w-5" /></span><div className="flex-1"><h2 className="font-display text-lg font-semibold">{title}</h2><p className="text-xs text-muted-foreground">{hint}</p></div><Button size="sm" variant="outline" onClick={() => add(kind)}><Plus /> Add {kind}</Button></div>
      <ul className="space-y-2">
        {of(kind).map((r) => (
          <li key={r.code} className="flex items-start gap-2">
            <span className="mt-2 w-11 shrink-0 rounded-lg bg-muted px-1 py-1 text-center text-xs font-bold">{r.code}</span>
            <Textarea rows={1} className="min-h-10" aria-label={`${r.code} description`} value={r.description} onChange={(e) => edit(r.code, { description: e.target.value })} placeholder={kind === "CO" ? "By the end, the learner can…" : "Graduates of the programme can…"} />
            {kind === "CO" ? <Select aria-label={`${r.code} level`} className="w-32" value={r.bloom_level ?? ""} onChange={(e) => edit(r.code, { bloom_level: e.target.value })}>{BLOOM.map((b) => <option key={b}>{b}</option>)}</Select> : null}
            <Button size="icon" variant="ghost" aria-label={`Remove ${r.code}`} onClick={() => { setRows(rows.filter((x) => x.code !== r.code)); setMap(Object.fromEntries(Object.entries(map).filter(([k]) => !k.split(":").includes(r.code)))); }}><Trash2 /></Button>
          </li>
        ))}
        {!of(kind).length ? <li className="rounded-xl border border-dashed py-5 text-center text-sm text-muted-foreground">None yet</li> : null}
      </ul>
    </section>
  );
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">{block("CO", "Course outcomes", "What a learner can do after this subject", Target)}{block("PO", "Programme outcomes", "What the whole programme prepares them for", Flag)}</div>
      {of("CO").length && of("PO").length ? (
        <section className="ssu-card overflow-x-auto p-4"><h2 className="mb-1 font-display text-lg font-semibold">CO – PO map</h2><p className="mb-3 text-xs text-muted-foreground">Tap a cell to set how strongly the CO supports the PO.</p>
          <table className="w-full min-w-[420px] border-separate border-spacing-1 text-center text-xs"><thead><tr><th />{of("PO").map((p) => <th key={p.code} title={p.description} className="font-bold">{p.code}</th>)}</tr></thead>
            <tbody>{of("CO").map((c) => <tr key={c.code}><th title={c.description} className="w-14 text-left font-bold">{c.code}</th>{of("PO").map((p) => { const k = `${c.code}:${p.code}`, v = map[k] ?? 0; return <td key={k}><button type="button" aria-label={`${c.code} to ${p.code}: ${LEVEL[v] || "not mapped"}`} onClick={() => setMap({ ...map, [k]: (v + 1) % 4 })} className={cn("h-9 w-full rounded-lg", !v && "bg-muted text-muted-foreground")} style={v ? { background: `color-mix(in srgb, var(--viz-4) ${v * 28}%, var(--card))`, color: v === 3 ? "#fff" : undefined } : undefined}>{v ? `${v} · ${LEVEL[v]}` : "–"}</button></td>; })}</tr>)}</tbody></table>
        </section>
      ) : null}
      <div className="flex justify-end"><Button loading={pending} onClick={save}><Save /> Save outcomes</Button></div>
    </div>
  );
}
