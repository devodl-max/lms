"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select } from "@/components/ui/input";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { setSubjectFaculty } from "../actions";

type Subject = { id: string; code: string; name: string; semester: number };
type Batch = { id: string; label: string; status: string };

/** Subjects × batches matrix; each cell is a faculty select saved on change. */
export function FacultyMatrix({ programId, subjects, batches, faculty, assignments }: { programId: string; subjects: Subject[]; batches: Batch[]; faculty: { id: string; name: string }[]; assignments: { subject_id: string; batch_id: string; faculty_id: string }[] }) {
  const router = useRouter();
  const [map, setMap] = React.useState<Record<string, string>>(() => Object.fromEntries(assignments.map((a) => [`${a.subject_id}:${a.batch_id}`, a.faculty_id])));
  const [saving, setSaving] = React.useState<string | null>(null);

  async function change(subjectId: string, batchId: string, facultyId: string) {
    const key = `${subjectId}:${batchId}`;
    const prev = map[key] ?? "";
    setMap((m) => ({ ...m, [key]: facultyId }));
    setSaving(key);
    const r = await setSubjectFaculty({ programId, subjectId, batchId, facultyId: facultyId || null });
    setSaving(null);
    if (!r.ok) { toast.error(r.error); setMap((m) => ({ ...m, [key]: prev })); } else router.refresh();
  }

  const unassigned = subjects.length * batches.length - Object.values(map).filter(Boolean).length;
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">{faculty.length} faculty available · {unassigned} cell(s) unassigned.</p>
      <Table>
        <THead>
          <TR>
            <TH className="sticky left-0 bg-muted/60">Subject</TH>
            {batches.map((b) => <TH key={b.id}><div className="flex flex-col gap-0.5"><span>{b.label}</span><StatusBadge status={b.status} className="w-fit" /></div></TH>)}
          </TR>
        </THead>
        <TBody>
          {subjects.map((s) => (
            <TR key={s.id}>
              <TD className="sticky left-0 bg-card"><div className="font-mono text-xs font-bold">{s.code}</div><div className="max-w-[200px] truncate text-xs text-muted-foreground">Sem {s.semester} · {s.name}</div></TD>
              {batches.map((b) => {
                const key = `${s.id}:${b.id}`;
                return (
                  <TD key={b.id}>
                    <Select aria-label={`Faculty for ${s.code} in ${b.label}`} value={map[key] ?? ""} onChange={(e) => change(s.id, b.id, e.target.value)} disabled={saving === key} className={`h-9 min-w-[160px] ${map[key] ? "border-green/50" : "border-gold/60"}`}>
                      <option value="">— unassigned —</option>
                      {faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </Select>
                  </TD>
                );
              })}
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
