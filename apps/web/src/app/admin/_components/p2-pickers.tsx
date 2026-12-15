"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Select, Label } from "@/components/ui/input";

export type PickerOption = { id: string; label: string };

/** Program → Batch → Semester cascade that writes `program`, `batch`, `bs` to the URL. */
export function BatchSemesterPicker({ programs, batches, semesters, value, levels = 3 }: { programs: PickerOption[]; batches: PickerOption[]; semesters: PickerOption[]; value: { program?: string; batch?: string; bs?: string }; levels?: 1 | 2 | 3 }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const set = (patch: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? q.set(k, v) : q.delete(k)));
    q.delete("page");
    router.push(`${pathname}?${q.toString()}`);
  };
  return (
    <div className="mb-4 grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-3">
      <div className="space-y-1">
        <Label htmlFor="pick-program">Program</Label>
        <Select id="pick-program" value={value.program ?? ""} onChange={(e) => set({ program: e.target.value, batch: "", bs: "" })}>
          <option value="">All programs</option>
          {programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </div>
      {levels >= 2 ? (
        <div className="space-y-1">
          <Label htmlFor="pick-batch">Batch</Label>
          <Select id="pick-batch" value={value.batch ?? ""} onChange={(e) => set({ batch: e.target.value, bs: "" })} disabled={!value.program}>
            <option value="">{value.program ? "All batches" : "Pick a program first"}</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </Select>
        </div>
      ) : null}
      {levels >= 3 ? (
        <div className="space-y-1">
          <Label htmlFor="pick-sem">Semester</Label>
          <Select id="pick-sem" value={value.bs ?? ""} onChange={(e) => set({ bs: e.target.value })} disabled={!value.batch}>
            <option value="">{value.batch ? "Select semester" : "Pick a batch first"}</option>
            {semesters.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </div>
      ) : null}
    </div>
  );
}
