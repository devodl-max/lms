"use client";
import * as React from "react";
import { istLocalToIso } from "@/lib/timetable";
import Link from "next/link";
import { toast } from "sonner";
import { ExternalLink, Link2, Video, ClipboardCheck, CheckCircle2, XCircle, MessageSquare, UserPlus, Mic, CloudDownload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Dialog, DialogContent, Tabs, TabsList, TabsTrigger, TabsContent, Switch } from "@/components/ui/primitives";
import { EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { fmtDateTime, fmtTime } from "@/lib/utils";
import { replaceLink, attachRecording, fetchRecording, setSessionStatus, createGuestSession } from "./actions";

export type SessionRow = { id: string; title: string | null; starts_at: string; ends_at: string; provider: string; join_url: string | null; recording_url: string | null; status: string; audio_only: boolean; is_guest_session: boolean; guest_name: string | null; has_meeting: boolean; attendance_synced_at: string | null; subject_id: string; subject: string; batch: string };
type Subject = { id: string; code: string; name: string; program_id: string };
type BS = { id: string; batch_id: string; program_id: string; label: string };

export function SessionsTable({ rows, subjects, batchSemesters, initialTab }: { rows: SessionRow[]; subjects: Subject[]; batchSemesters: BS[]; initialTab: string }) {
  const [pending, start] = React.useTransition();
  const [subject, setSubject] = React.useState(""); const [q, setQ] = React.useState("");
  const [linkFor, setLinkFor] = React.useState<SessionRow | null>(null);
  const [recFor, setRecFor] = React.useState<SessionRow | null>(null);
  const [guestOpen, setGuestOpen] = React.useState(false);
  const now = Date.now();
  const filt = (r: SessionRow) => (!subject || r.subject_id === subject) && (!q || `${r.title ?? ""} ${r.subject} ${r.guest_name ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const upcoming = rows.filter((r) => new Date(r.ends_at).getTime() >= now && r.status !== "cancelled" && filt(r)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = rows.filter((r) => new Date(r.ends_at).getTime() < now || r.status === "cancelled").filter(filt);
  const run = (fn: () => Promise<{ ok: true; data?: unknown } | { ok: false; error: string }>, msg: string, after?: () => void) => start(async () => { const r = await fn(); if (r.ok) { toast.success(msg); after?.(); } else toast.error(r.error); });

  const table = (list: SessionRow[], empty: string) => list.length === 0 ? <EmptyState icon={Video} title={empty} /> : (
    <Table>
      <THead><TR><TH>When</TH><TH>Session</TH><TH>Batch</TH><TH>Provider</TH><TH>Status</TH><TH className="text-right">Actions</TH></TR></THead>
      <TBody>{list.map((s) => {
        const live = new Date(s.starts_at).getTime() <= now && new Date(s.ends_at).getTime() >= now;
        return (
          <TR key={s.id}>
            <TD className="whitespace-nowrap text-xs"><div className="font-medium">{fmtDateTime(s.starts_at)}</div><div className="text-muted-foreground">to {fmtTime(s.ends_at)}</div></TD>
            <TD><div className="font-medium">{s.title ?? s.subject}</div><div className="text-xs text-muted-foreground">{s.subject}{s.is_guest_session ? ` · Guest: ${s.guest_name}` : ""}</div><div className="mt-0.5 flex gap-1">{s.audio_only ? <Badge variant="muted"><Mic className="h-3 w-3" /> audio</Badge> : null}{s.recording_url ? <Badge variant="success"><Video className="h-3 w-3" /> recording</Badge> : null}{s.attendance_synced_at ? <Badge variant="outline">attendance ✓</Badge> : null}</div></TD>
            <TD className="text-xs">{s.batch}</TD>
            <TD><Badge variant="outline">{s.provider}</Badge></TD>
            <TD>{live ? <Badge variant="success">Live</Badge> : <StatusBadge status={s.status} />}</TD>
            <TD className="text-right"><div className="flex flex-wrap justify-end gap-1">
              {s.join_url ? <Button asChild size="sm" variant={live ? "success" : "outline"}><a href={s.join_url} target="_blank" rel="noreferrer"><ExternalLink /> Join</a></Button> : null}
              <Button size="sm" variant="ghost" onClick={() => setLinkFor(s)} aria-label="Replace link"><Link2 /></Button>
              <Button asChild size="sm" variant="ghost" aria-label="Attendance"><Link href={`/faculty/sessions/${s.id}/attendance`}><ClipboardCheck /></Link></Button>
              <Button asChild size="sm" variant="ghost" aria-label="Chat & details"><Link href={`/faculty/sessions/${s.id}`}><MessageSquare /></Link></Button>
              <Button size="sm" variant="ghost" onClick={() => setRecFor(s)} aria-label="Recording"><Video /></Button>
              {s.status !== "completed" ? <Button size="sm" variant="ghost" className="text-green" loading={pending} aria-label="Mark completed" onClick={() => run(() => setSessionStatus({ id: s.id, status: "completed" }), "Marked completed")}><CheckCircle2 /></Button> : null}
              {s.status !== "cancelled" && s.status !== "completed" ? <Button size="sm" variant="ghost" className="text-destructive" loading={pending} aria-label="Cancel session" onClick={() => { if (confirm("Cancel this session and notify students?")) run(() => setSessionStatus({ id: s.id, status: "cancelled" }), "Session cancelled"); }}><XCircle /></Button> : null}
            </div></TD>
          </TR>
        );
      })}</TBody>
    </Table>
  );

  return (
    <div className="space-y-3">
      <div className="ssu-card flex flex-wrap items-end gap-2 p-3">
        <Select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" className="w-auto min-w-40"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title / guest" aria-label="Search" className="w-auto" />
        <Button className="ml-auto" variant="gold" onClick={() => setGuestOpen(true)}><UserPlus /> Guest / expert session</Button>
      </div>
      <Tabs defaultValue={initialTab === "past" ? "past" : "upcoming"}>
        <TabsList><TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger><TabsTrigger value="past">Past ({past.length})</TabsTrigger></TabsList>
        <TabsContent value="upcoming">{table(upcoming, "No upcoming sessions")}</TabsContent>
        <TabsContent value="past">{table(past, "No past sessions")}</TabsContent>
      </Tabs>

      <LinkDialog s={linkFor} onClose={() => setLinkFor(null)} />
      <RecordingDialog s={recFor} onClose={() => setRecFor(null)} />
      <GuestDialog open={guestOpen} onClose={() => setGuestOpen(false)} subjects={subjects} batchSemesters={batchSemesters} />
    </div>
  );
}

function LinkDialog({ s, onClose }: { s: SessionRow | null; onClose: () => void }) {
  const [pending, start] = React.useTransition();
  const [provider, setProvider] = React.useState("meet"); const [url, setUrl] = React.useState("");
  React.useEffect(() => { setProvider(s?.provider === "teams" ? "meet" : s?.provider ?? "meet"); setUrl(s?.join_url ?? ""); }, [s]);
  return (
    <Dialog open={!!s} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Replace meeting link" description="Use a custom Google Meet / Zoom / other URL instead of the generated Teams link.">
        <Field label="Provider"><Select value={provider} onChange={(e) => setProvider(e.target.value)}><option value="teams">Microsoft Teams</option><option value="meet">Google Meet</option><option value="zoom">Zoom</option><option value="custom">Custom</option></Select></Field>
        <Field label="Join URL" required><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" /></Field>
        <Button loading={pending} onClick={() => start(async () => { const r = await replaceLink({ id: s!.id, provider, join_url: url }); if (r.ok) { toast.success("Link replaced"); onClose(); } else toast.error(r.error); })}><Link2 /> Save link</Button>
      </DialogContent>
    </Dialog>
  );
}

function RecordingDialog({ s, onClose }: { s: SessionRow | null; onClose: () => void }) {
  const [pending, start] = React.useTransition();
  const [url, setUrl] = React.useState("");
  React.useEffect(() => setUrl(s?.recording_url ?? ""), [s]);
  return (
    <Dialog open={!!s} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Session recording" description="Paste a OneDrive / YouTube / any share link, or fetch it from Teams.">
        <Field label="Recording URL"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>
        <div className="flex flex-wrap gap-2">
          <Button loading={pending} onClick={() => start(async () => { const r = await attachRecording({ id: s!.id, recording_url: url || null }); if (r.ok) { toast.success(url ? "Recording attached" : "Recording removed"); onClose(); } else toast.error(r.error); })}><Video /> Save</Button>
          <Button variant="outline" loading={pending} onClick={() => start(async () => { const r = await fetchRecording({ id: s!.id }); if (r.ok) { setUrl(r.data!.url); toast.success("Fetched from Teams"); } else toast.error(r.error); })}><CloudDownload /> Fetch from Teams</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GuestDialog({ open, onClose, subjects, batchSemesters }: { open: boolean; onClose: () => void; subjects: Subject[]; batchSemesters: BS[] }) {
  const [pending, start] = React.useTransition();
  const [f, setF] = React.useState({ subject_id: subjects[0]?.id ?? "", batch_semester_id: "", title: "", guest_name: "", starts_at: "", ends_at: "", provider: "teams", join_url: "", audio_only: false });
  const bs = batchSemesters.filter((b) => !f.subject_id || b.program_id === subjects.find((s) => s.id === f.subject_id)?.program_id);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Guest / expert session" description="External expert webinar for a batch. A Teams meeting is created automatically unless you paste your own link. Students are notified.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Subject" required><Select value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value, batch_semester_id: "" })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
          <Field label="Batch semester" required><Select value={f.batch_semester_id} onChange={(e) => setF({ ...f, batch_semester_id: e.target.value })}><option value="">Select…</option>{bs.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></Field>
          <Field label="Title" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Industry talk: Analytics in retail" /></Field>
          <Field label="Guest name" required><Input value={f.guest_name} onChange={(e) => setF({ ...f, guest_name: e.target.value })} /></Field>
          <Field label="Starts (IST)" required><Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
          <Field label="Ends (IST)" required><Input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
          <Field label="Provider"><Select value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })}><option value="teams">Teams (auto-create)</option><option value="meet">Google Meet</option><option value="zoom">Zoom</option><option value="custom">Custom</option></Select></Field>
          <Field label="Join URL (optional for Teams)"><Input value={f.join_url} onChange={(e) => setF({ ...f, join_url: e.target.value })} placeholder="https://…" /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><Switch checked={f.audio_only} onCheckedChange={(v) => setF({ ...f, audio_only: v })} /> Audio-only session (low bandwidth)</label>
        <Button loading={pending} disabled={!f.batch_semester_id || !f.title || !f.guest_name || !f.starts_at || !f.ends_at} onClick={() => start(async () => { const r = await createGuestSession({ ...f, starts_at: istLocalToIso(f.starts_at), ends_at: istLocalToIso(f.ends_at) }); if (r.ok) { toast.success("Guest session scheduled"); onClose(); } else toast.error(r.error); })}><UserPlus /> Schedule</Button>
      </DialogContent>
    </Dialog>
  );
}
