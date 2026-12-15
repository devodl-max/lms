"use client";
import * as React from "react";
import { Search, X } from "lucide-react";
import { Input, Label } from "@/components/ui/input";

type Item = { id: string; name: string; email: string | null; enrolment: string | null };

/** Async student picker: writes the chosen id to a hidden input named `name`. */
export function StudentSearch({ name = "student_id", label = "Student", required }: { name?: string; label?: string; required?: boolean }) {
  const [q, setQ] = React.useState("");
  const [items, setItems] = React.useState<Item[]>([]);
  const [picked, setPicked] = React.useState<Item | null>(null);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (q.trim().length < 2 || picked) { setItems([]); return; }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/fees/students?q=${encodeURIComponent(q)}`);
        const json = (await res.json()) as { items: Item[] };
        setItems(json.items ?? []); setOpen(true);
      } catch { setItems([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, picked]);
  return (
    <div className="relative space-y-1.5">
      <Label>{label} {required ? <span className="text-destructive">*</span> : null}</Label>
      <input type="hidden" name={name} value={picked?.id ?? ""} required={required} />
      {picked ? (
        <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span><b>{picked.name}</b> <span className="text-xs text-muted-foreground">{picked.enrolment ?? picked.email}</span></span>
          <button type="button" aria-label="Clear student" onClick={() => { setPicked(null); setQ(""); }} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search by name, email or enrolment ID" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} aria-label="Search student" />
        </div>
      )}
      {open && items.length > 0 && !picked ? (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border bg-card p-1 shadow-lg">
          {items.map((it) => (
            <li key={it.id}>
              <button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { setPicked(it); setOpen(false); }}>
                <div className="font-medium">{it.name}</div>
                <div className="text-xs text-muted-foreground">{it.enrolment ?? "—"} · {it.email}</div>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
