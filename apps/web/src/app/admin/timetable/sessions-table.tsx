"use client";
import * as React from "react";
import { CalendarClock, XCircle, Video, Headphones, ExternalLink, Pencil, Link2 } from "lucide-react";
import { Checkbox } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { fmtDate, fmtTime } from "@/lib/utils";
import { ActionDialog, ActionButton } from "../_components/p1-action-dialog";
import { Pill } from "../_components/p1-ui";
import { rescheduleSessions, cancelSessions, createMeetingsForSessions, updateSession } from "./actions";

export type SessionRow = { id: string; title: string | null; starts_at: string; ends_at: string; status: string; provider: string; join_url: string | null; audio_only: boolean; subject: string; subject_name: string; faculty: string | null; faculty_id: string | null };

import { isoToIstLocal } from "@/lib/timetable";

const CLASH_FIELD = { name: "clashes", label: "If it clashes", type: "select" as const, options: [{ value: "block", label: "Stop and show me" }, { value: "allow", label: "Move anyway (I have checked)" }], defaultValue: "block" };

export function SessionsTable({ sessions, batchSemesterId, faculty }: { sessions: SessionRow[]; batchSemesterId: string; faculty: { id: string; name: string }[] }) {
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const ids = Array.from(sel);
  const allChecked = sessions.length > 0 && sessions.every((s) => sel.has(s.id));
  const toggle = (id: string, v: boolean) => setSel((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n; });
  const clear = () => setSel(new Set());

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{ids.length ? <b>{ids.length} selected</b> : "Select sessions for bulk actions"}</span>
        <ActionDialog label="Bulk reschedule" icon={CalendarClock} variant="gold" disabled={!ids.length} title={`Reschedule ${ids.length} session(s)`} description="Shift by days/minutes (keeps duration) or move all to one date (keeps start time, IST). Clashes with holidays, the batch or the faculty are checked; learners and Teams are updated."
          fields={[{ name: "mode", label: "Mode", type: "select", options: [{ value: "shift", label: "Shift by…" }, { value: "move", label: "Move to date" }] }, { name: "days", label: "Days (±)", type: "number", defaultValue: 0 }, { name: "minutes", label: "Minutes (±)", type: "number", defaultValue: 0 }, { name: "date", label: "Target date (move mode)", type: "date" }, { name: "reason", label: "Reason (sent to learners)" }, CLASH_FIELD]}
          confirmLabel="Reschedule" action={async (v) => { const r = await rescheduleSessions({ ids, mode: v.mode as "shift" | "move", days: Number(v.days || 0), minutes: Number(v.minutes || 0), date: v.date || undefined, reason: v.reason, allowConflicts: v.clashes === "allow" }); if (r.ok) clear(); return r; }} />
        <ActionDialog label="Cancel" icon={XCircle} variant="destructive" disabled={!ids.length} title={`Cancel ${ids.length} session(s)?`} description="Learners of the batch are told by dashboard, email and SMS." fields={[{ name: "reason", label: "Reason (sent to learners)", type: "textarea" }]} confirmLabel="Cancel sessions" action={async (v) => { const r = await cancelSessions({ ids, reason: v.reason }); if (r.ok) clear(); return r; }} />
        <ActionButton label={ids.length ? "Create Teams meetings (selected)" : "Create Teams meetings (all without link)"} icon={Link2} variant="outline" action={() => createMeetingsForSessions(ids.length ? { ids } : { batchSemesterId })} />
      </div>
      <Table>
        <THead>
          <TR>
            <TH className="w-8"><Checkbox aria-label="Select all" checked={allChecked} onCheckedChange={(v) => setSel(v === true ? new Set(sessions.map((s) => s.id)) : new Set())} /></TH>
            <TH>Date</TH><TH>Time</TH><TH>Subject</TH><TH>Faculty</TH><TH>Provider</TH><TH>Status</TH><TH className="text-right">Actions</TH>
          </TR>
        </THead>
        <TBody>
          {sessions.map((s) => (
            <TR key={s.id} className={sel.has(s.id) ? "bg-gold/10" : s.status === "cancelled" ? "opacity-60" : undefined}>
              <TD><Checkbox aria-label={`Select session ${s.subject} ${s.starts_at}`} checked={sel.has(s.id)} onCheckedChange={(v) => toggle(s.id, v === true)} /></TD>
              <TD className="whitespace-nowrap text-xs">{fmtDate(s.starts_at, "EEE d MMM yyyy")}</TD>
              <TD className="whitespace-nowrap text-xs">{fmtTime(s.starts_at)} – {fmtTime(s.ends_at)}</TD>
              <TD><div className="font-semibold">{s.subject}</div><div className="max-w-[220px] truncate text-xs text-muted-foreground">{s.title ?? s.subject_name}</div></TD>
              <TD className="text-xs">{s.faculty ?? <span className="text-muted-foreground">—</span>}</TD>
              <TD><div className="flex items-center gap-1"><Pill tone={s.join_url ? "green" : "gold"} icon={s.audio_only ? Headphones : Video}>{s.provider}</Pill>{s.join_url ? <a href={s.join_url} target="_blank" rel="noreferrer" aria-label="Open join link" className="text-muted-foreground hover:text-primary"><ExternalLink className="h-3.5 w-3.5" /></a> : null}</div></TD>
              <TD><StatusBadge status={s.status} /></TD>
              <TD className="text-right">
                <ActionDialog label="" icon={Pencil} variant="ghost" size="icon-sm" title="Edit session"
                  fields={[{ name: "title", label: "Title", defaultValue: s.title ?? "" }, { name: "starts_at", label: "Starts (IST)", type: "datetime-local", required: true, defaultValue: isoToIstLocal(s.starts_at) }, { name: "ends_at", label: "Ends (IST)", type: "datetime-local", required: true, defaultValue: isoToIstLocal(s.ends_at) }, { name: "faculty_id", label: "Faculty", type: "select", options: [{ value: "", label: "—" }, ...faculty.map((f) => ({ value: f.id, label: f.name }))], defaultValue: s.faculty_id ?? "" }, { name: "provider", label: "Provider", type: "select", options: ["teams", "meet", "zoom", "custom"].map((p) => ({ value: p, label: p })), defaultValue: s.provider }, { name: "join_url", label: "Join URL", defaultValue: s.join_url ?? "" }, { name: "audio_only", label: "Audio only", type: "select", options: [{ value: "no", label: "No" }, { value: "yes", label: "Yes" }], defaultValue: s.audio_only ? "yes" : "no" }, CLASH_FIELD]}
                  confirmLabel="Save" action={(v) => updateSession({ id: s.id, title: v.title, starts_at: v.starts_at, ends_at: v.ends_at, allowConflicts: v.clashes === "allow", faculty_id: v.faculty_id || null, provider: v.provider as "teams", join_url: v.join_url, audio_only: v.audio_only === "yes" })} />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
