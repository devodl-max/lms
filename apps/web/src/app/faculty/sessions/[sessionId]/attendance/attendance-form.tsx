"use client";
import * as React from "react";
import { toast } from "sonner";
import { Save, CloudDownload, CheckCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/primitives";
import { EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { markAttendance, syncAttendance } from "../../actions";

export type AttendanceRow = { student_id: string; name: string; email: string; enrolment_id: string; present: boolean; duration_minutes: number; source: string | null };

export function AttendanceForm({ sessionId, rows: initial, durationDefault, hasMeeting }: { sessionId: string; rows: AttendanceRow[]; durationDefault: number; hasMeeting: boolean }) {
  const [rows, setRows] = React.useState(initial);
  const [q, setQ] = React.useState("");
  const [pending, start] = React.useTransition();
  React.useEffect(() => setRows(initial), [initial]);
  const list = rows.filter((r) => !q || `${r.name} ${r.email} ${r.enrolment_id}`.toLowerCase().includes(q.toLowerCase()));
  const setAll = (present: boolean) => setRows(rows.map((r) => ({ ...r, present, duration_minutes: present ? (r.duration_minutes || durationDefault) : 0 })));
  const save = () => start(async () => { const r = await markAttendance({ session_id: sessionId, rows: rows.map(({ student_id, present, duration_minutes }) => ({ student_id, present, duration_minutes })) }); r.ok ? toast.success(`Saved ${r.data!.saved} rows`) : toast.error(r.error); });
  if (initial.length === 0) return <EmptyState title="No students in this batch" description="Attendance can be marked once students are enrolled in the batch." />;
  return (
    <div className="space-y-3">
      <div className="ssu-card flex flex-wrap items-center gap-2 p-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student" aria-label="Search" className="w-auto" />
        <Button size="sm" variant="outline" onClick={() => setAll(true)}><CheckCheck /> All present</Button>
        <Button size="sm" variant="outline" onClick={() => setAll(false)}><XCircle /> All absent</Button>
        <span className="text-sm text-muted-foreground">{rows.filter((r) => r.present).length} / {rows.length} present</span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" loading={pending} onClick={() => start(async () => { const r = await syncAttendance({ session_id: sessionId }); r.ok ? toast.success(`Synced ${r.data!.matched} of ${r.data!.reported} from Teams report`) : toast.error(r.error); })} title={hasMeeting ? "" : "No Teams meeting id; mock report will be used"}><CloudDownload /> Sync from Teams</Button>
          <Button size="sm" loading={pending} onClick={save}><Save /> Save manual attendance</Button>
        </div>
      </div>
      <Table>
        <THead><TR><TH className="w-12">Present</TH><TH>Student</TH><TH>Enrolment ID</TH><TH>Duration (min)</TH><TH>Source</TH></TR></THead>
        <TBody>{list.map((r) => (
          <TR key={r.student_id} className={r.present ? "" : "opacity-70"}>
            <TD><Checkbox checked={r.present} aria-label={`${r.name} present`} onCheckedChange={(v) => setRows(rows.map((x) => x.student_id === r.student_id ? { ...x, present: !!v, duration_minutes: v ? (x.duration_minutes || durationDefault) : 0 } : x))} /></TD>
            <TD><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.email}</div></TD>
            <TD className="font-mono text-xs">{r.enrolment_id}</TD>
            <TD><Input type="number" min={0} className="w-24" value={r.duration_minutes} aria-label={`${r.name} duration`} onChange={(e) => setRows(rows.map((x) => x.student_id === r.student_id ? { ...x, duration_minutes: Number(e.target.value) } : x))} /></TD>
            <TD>{r.source ? <Badge variant={r.source === "manual" ? "gold" : "muted"}>{r.source}</Badge> : <span className="text-xs text-muted-foreground">unmarked</span>}</TD>
          </TR>
        ))}</TBody>
      </Table>
    </div>
  );
}
