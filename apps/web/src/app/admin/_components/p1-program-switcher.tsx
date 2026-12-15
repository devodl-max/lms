"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Layers } from "lucide-react";
import { Select } from "@/components/ui/input";

export type SwitcherOption = { id: string; label: string };

/**
 * Program (and optional batch / semester) switcher placed at the top of multi-program admin pages.
 * Updates the URL query (`?program=&batch=&bs=`) so Server Components re-render with the new scope.
 */
export function ProgramSwitcher({ programs, batches, semesters, selected, allLabel = "All programs" }: {
  programs: SwitcherOption[];
  batches?: SwitcherOption[];
  semesters?: SwitcherOption[];
  selected: { program?: string; batch?: string; bs?: string };
  allLabel?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  function update(key: "program" | "batch" | "bs", value: string) {
    const u = new URLSearchParams(search.toString());
    if (value) u.set(key, value); else u.delete(key);
    if (key === "program") { u.delete("batch"); u.delete("bs"); u.delete("page"); }
    if (key === "batch") { u.delete("bs"); u.delete("page"); }
    router.push(`${pathname}?${u.toString()}`);
  }

  return (
    <div className="ssu-card mb-4 flex flex-wrap items-center gap-3 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-primary"><Layers className="h-4 w-4" /> Scope</div>
      <label className="flex items-center gap-2 text-sm">
        <span className="text-xs font-medium text-muted-foreground">Program</span>
        <Select aria-label="Program" value={selected.program ?? ""} onChange={(e) => update("program", e.target.value)} className="h-9 w-56">
          <option value="">{allLabel}</option>
          {programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </label>
      {batches ? (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-xs font-medium text-muted-foreground">Batch</span>
          <Select aria-label="Batch" value={selected.batch ?? ""} onChange={(e) => update("batch", e.target.value)} className="h-9 w-44" disabled={!selected.program}>
            <option value="">{selected.program ? "Select batch" : "Pick a program"}</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </Select>
        </label>
      ) : null}
      {semesters ? (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-xs font-medium text-muted-foreground">Semester</span>
          <Select aria-label="Semester" value={selected.bs ?? ""} onChange={(e) => update("bs", e.target.value)} className="h-9 w-44" disabled={!selected.batch}>
            <option value="">{selected.batch ? "Select semester" : "Pick a batch"}</option>
            {semesters.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </label>
      ) : null}
    </div>
  );
}
