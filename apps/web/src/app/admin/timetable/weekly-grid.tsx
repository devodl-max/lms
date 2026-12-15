"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Save, Wand2, Trash2, Headphones, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { Field, Input, Select } from "@/components/ui/input";
import { cn, fmtDate } from "@/lib/utils";
import { saveWeeklyGrid, generateSessionsAction } from "./actions";

export type GridSlot = { day: number; start: string; end: string; subject_id: string; faculty_id?: string | null; provider?: "teams" | "meet" | "zoom" | "custom"; audio_only?: boolean };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 16 }, (_, i) => 7 + i); // 07:00 … 22:00
const pad = (n: number) => String(n).padStart(2, "0");
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export function WeeklyGrid({ batchSemesterId, initial, subjects, faculty, facultyBySubject, holidays }: {
  batchSemesterId: string; initial: GridSlot[]; subjects: { id: string; code: string; name: string }[]; faculty: { id: string; name: string }[]; facultyBySubject: Record<string, string[]>; holidays: { title: string; date: string; end_date: string | null }[];
}) {
  const router = useRouter();
  const [slots, setSlots] = React.useState<GridSlot[]>(initial);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState<"save" | "gen" | null>(null);
  const [editing, setEditing] = React.useState<{ index: number | null; slot: GridSlot } | null>(null);

  const colours = React.useMemo(() => Object.fromEntries(subjects.map((s, i) => [s.id, ["bg-primary/15 text-primary border-primary/30", "bg-gold/25 text-ink border-gold/50", "bg-green/15 text-green border-green/30", "bg-sky-100 text-sky-800 border-sky-300", "bg-violet-100 text-violet-800 border-violet-300", "bg-orange-100 text-orange-800 border-orange-300"][i % 6]])), [subjects]);
  const subjectCode = (id: string) => subjects.find((s) => s.id === id)?.code ?? "?";
  const facultyName = (id?: string | null) => faculty.find((f) => f.id === id)?.name ?? "";

  function openNew(day: number, hour: number) {
    const sid = subjects[0]?.id ?? "";
    setEditing({ index: null, slot: { day, start: `${pad(hour)}:00`, end: `${pad(hour + 1)}:00`, subject_id: sid, faculty_id: facultyBySubject[sid]?.[0] ?? null, provider: "teams", audio_only: false } });
  }
  function commit(slot: GridSlot) {
    if (toMin(slot.start) >= toMin(slot.end)) { toast.error("End time must be after start"); return; }
    setSlots((s) => (editing?.index === null || editing?.index === undefined ? [...s, slot] : s.map((x, i) => (i === editing.index ? slot : x))));
    setDirty(true); setEditing(null);
  }
  function remove(index: number) { setSlots((s) => s.filter((_, i) => i !== index)); setDirty(true); setEditing(null); }

  async function save() {
    setBusy("save");
    try {
      const res = await saveWeeklyGrid({ batchSemesterId, slots: slots.map((s) => ({ ...s, faculty_id: s.faculty_id || null, provider: s.provider ?? "teams", audio_only: !!s.audio_only })) });
      if (res.ok) { toast.success(res.message ?? "Saved"); setDirty(false); router.refresh(); } else toast.error(res.error);
    } finally { setBusy(null); }
  }
  async function generate() {
    if (dirty) { toast.warning("Save the grid first"); return; }
    setBusy("gen");
    try {
      const res = await generateSessionsAction({ batchSemesterId });
      if (res.ok) { toast.success(res.message ?? "Generated"); router.refresh(); } else toast.error(res.error);
    } finally { setBusy(null); }
  }

  const slotsAt = (day: number, hour: number) => slots.map((s, index) => ({ s, index })).filter(({ s }) => s.day === day && Math.floor(toMin(s.start) / 60) === hour);
  const hoursPerWeek = slots.reduce((a, s) => a + (toMin(s.end) - toMin(s.start)) / 60, 0);

  return (
    <div className="ssu-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span><b>{slots.length}</b> slot(s) · <b>{hoursPerWeek.toFixed(1)}</b> h/week</span>
          {subjects.map((s) => <span key={s.id} className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", colours[s.id])}>{s.code}</span>)}
          {dirty ? <span className="text-xs text-gold">Unsaved changes</span> : null}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => openNew(1, 18)}><Plus /> Add slot</Button>
          <Button type="button" variant="gold" size="sm" onClick={save} loading={busy === "save"} disabled={!dirty && initial.length === slots.length}><Save /> Save grid</Button>
          <Button type="button" variant="success" size="sm" onClick={generate} loading={busy === "gen"} disabled={!slots.length}><Wand2 /> Generate sessions</Button>
        </div>
      </div>
      {holidays.length ? <div className="flex items-center gap-2 border-b bg-gold/10 px-3 py-1.5 text-xs"><Sun className="h-3.5 w-3.5 text-gold" /> Holidays skipped during generation: {holidays.map((h) => `${fmtDate(h.date, "d MMM")}${h.end_date ? "–" + fmtDate(h.end_date, "d MMM") : ""} ${h.title}`).join(" · ")}</div> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[840px] border-collapse text-xs">
          <thead><tr className="bg-muted/60"><th className="w-14 border-b p-1 text-left font-semibold text-muted-foreground">IST</th>{DAYS.map((d) => <th key={d} className="border-b border-l p-1 text-left font-semibold">{d}</th>)}</tr></thead>
          <tbody>
            {HOURS.map((h) => (
              <tr key={h} className="h-12">
                <td className="border-b p-1 align-top text-muted-foreground">{pad(h)}:00</td>
                {DAYS.map((_, di) => {
                  const day = di + 1;
                  const here = slotsAt(day, h);
                  return (
                    <td key={day} className="relative border-b border-l p-0.5 align-top hover:bg-muted/40" onClick={() => here.length === 0 && openNew(day, h)} role="button" aria-label={`Add slot ${DAYS[di]} ${pad(h)}:00`}>
                      {here.map(({ s, index }) => (
                        <button type="button" key={index} onClick={(e) => { e.stopPropagation(); setEditing({ index, slot: s }); }} className={cn("mb-0.5 w-full rounded-md border px-1.5 py-1 text-left shadow-sm transition hover:brightness-95", colours[s.subject_id] ?? "bg-muted")}>
                          <div className="flex items-center justify-between gap-1 font-bold"><span>{subjectCode(s.subject_id)}</span>{s.audio_only ? <Headphones className="h-3 w-3" /> : null}</div>
                          <div className="truncate">{s.start}–{s.end}{facultyName(s.faculty_id) ? ` · ${facultyName(s.faculty_id).split(" ")[0]}` : ""}</div>
                        </button>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing?.index === null ? "Add class slot" : "Edit class slot"} description="Sessions are generated for every matching weekday in the semester, skipping holidays.">
          {editing ? <SlotForm slot={editing.slot} subjects={subjects} faculty={faculty} facultyBySubject={facultyBySubject} onSubmit={commit} onDelete={editing.index !== null ? () => remove(editing.index as number) : undefined} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SlotForm({ slot, subjects, faculty, facultyBySubject, onSubmit, onDelete }: { slot: GridSlot; subjects: { id: string; code: string; name: string }[]; faculty: { id: string; name: string }[]; facultyBySubject: Record<string, string[]>; onSubmit: (s: GridSlot) => void; onDelete?: () => void }) {
  const [s, setS] = React.useState<GridSlot>(slot);
  const assigned = facultyBySubject[s.subject_id] ?? [];
  const facultyOpts = [...faculty.filter((f) => assigned.includes(f.id)), ...faculty.filter((f) => !assigned.includes(f.id))];
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(s); }} className="grid gap-3 sm:grid-cols-2">
      <Field label="Day"><Select value={s.day} onChange={(e) => setS({ ...s, day: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</Select></Field>
      <Field label="Subject"><Select value={s.subject_id} onChange={(e) => { const sid = e.target.value; setS({ ...s, subject_id: sid, faculty_id: facultyBySubject[sid]?.[0] ?? s.faculty_id ?? null }); }}>{subjects.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</Select></Field>
      <Field label="Start"><Input type="time" value={s.start} onChange={(e) => setS({ ...s, start: e.target.value })} required /></Field>
      <Field label="End"><Input type="time" value={s.end} onChange={(e) => setS({ ...s, end: e.target.value })} required /></Field>
      <Field label="Faculty" hint={assigned.length ? "Assigned faculty listed first" : "No faculty assigned to this subject for the batch yet"}>
        <Select value={s.faculty_id ?? ""} onChange={(e) => setS({ ...s, faculty_id: e.target.value || null })}><option value="">— none —</option>{facultyOpts.map((f) => <option key={f.id} value={f.id}>{assigned.includes(f.id) ? "★ " : ""}{f.name}</option>)}</Select>
      </Field>
      <Field label="Provider"><Select value={s.provider ?? "teams"} onChange={(e) => setS({ ...s, provider: e.target.value as GridSlot["provider"] })}>{["teams", "meet", "zoom", "custom"].map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={!!s.audio_only} onChange={(e) => setS({ ...s, audio_only: e.target.checked })} className="h-4 w-4" /> Audio-only (low bandwidth) session</label>
      <div className="flex justify-between gap-2 sm:col-span-2">
        {onDelete ? <Button type="button" variant="destructive" size="sm" onClick={onDelete}><Trash2 /> Remove</Button> : <span />}
        <Button type="submit" variant="gold">Apply</Button>
      </div>
    </form>
  );
}
