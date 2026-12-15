"use client";
import * as React from "react";
import { ArrowRightLeft } from "lucide-react";
import { Select } from "@/components/ui/input";
import { ActionButton, useSelection, type ActionResult } from "./p2-client";

/** Bulk bar: pick a target mentor and move the selected learners. Must sit inside a SelectionProvider. */
export function ReassignBar({ mentors, action }: { mentors: { id: string; label: string }[]; action: (target: string, ids: string[]) => Promise<ActionResult> }) {
  const { sel, setAll } = useSelection();
  const [target, setTarget] = React.useState("");
  const ids = Array.from(sel);
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
      <span className="text-sm text-muted-foreground">{ids.length} selected</span>
      <Select value={target} onChange={(e) => setTarget(e.target.value)} className="w-64" aria-label="Target mentor">
        <option value="">Move to mentor…</option>
        {mentors.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </Select>
      <ActionButton size="sm" icon={ArrowRightLeft} disabled={!target || ids.length === 0} action={() => action(target, ids)} onDone={(r) => { if (r.ok) setAll(ids, false); }}>Reassign</ActionButton>
    </div>
  );
}
