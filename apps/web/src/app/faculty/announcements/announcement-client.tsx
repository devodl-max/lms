"use client";
import * as React from "react";
import { istLocalToIso } from "@/lib/timetable";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Trash2, CalendarClock, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/primitives";
import { createAnnouncement, sendAnnouncementNow, deleteAnnouncement } from "./actions";

type Channel = "dashboard" | "email" | "sms" | "push";

export function AnnouncementForm({ subjects }: { subjects: { id: string; code: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [f, setF] = React.useState({ subject_id: subjects[0]?.id ?? "", title: "", body: "", schedule: "" });
  const [channels, setChannels] = React.useState<Channel[]>(["dashboard", "email"]);
  const toggle = (c: Channel, on: boolean) => setChannels((cs) => (on ? [...new Set([...cs, c])] : cs.filter((x) => x !== c)));

  function submit() {
    start(async () => {
      const r = await createAnnouncement({ subject_id: f.subject_id, title: f.title, body: f.body, channels, scheduled_at: f.schedule ? istLocalToIso(f.schedule) : null });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data?.scheduled ? "Announcement scheduled" : `Sent to ${r.data?.delivered ?? 0} students`);
      setF({ ...f, title: "", body: "", schedule: "" });
      router.refresh();
    });
  }

  if (!subjects.length) return <p className="text-sm text-muted-foreground">You have no assigned subjects yet.</p>;
  return (
    <div className="space-y-3">
      <Field label="Subject" required><Select value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
      <Field label="Title" required><Input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Extra revision class on Saturday" /></Field>
      <Field label="Message" required hint="Markdown supported: **bold**, lists, links."><Textarea rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
      <div>
        <div className="mb-1.5 text-sm font-medium">Channels</div>
        <div className="flex flex-wrap gap-3 text-sm">
          {(["dashboard", "email", "sms", "push"] as Channel[]).map((c) => (
            <label key={c} className="flex items-center gap-1.5 capitalize"><Checkbox checked={channels.includes(c)} disabled={c === "dashboard"} onCheckedChange={(v) => toggle(c, !!v)} /> {c}</label>
          ))}
        </div>
      </div>
      <Field label="Schedule (optional)" hint="Leave empty to send now."><Input type="datetime-local" value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })} /></Field>
      <Button className="w-full" loading={pending} disabled={f.title.trim().length < 3 || f.body.trim().length < 3} onClick={submit}>
        {f.schedule ? <><CalendarClock /> Schedule</> : <><Megaphone /> Send now</>}
      </Button>
    </div>
  );
}

export function AnnouncementRowActions({ id, sent }: { id: string; sent: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <div className="flex gap-1">
      {!sent ? (
        <Button size="sm" variant="gold" loading={pending} onClick={() => start(async () => { const r = await sendAnnouncementNow({ id }); if (r.ok) { toast.success(`Sent to ${r.data?.delivered ?? 0} students`); router.refresh(); } else toast.error(r.error); })}><Send /> Send now</Button>
      ) : null}
      <Button size="icon-sm" variant="ghost" aria-label="Delete announcement" disabled={pending} onClick={() => { if (!confirm("Delete this announcement?")) return; start(async () => { const r = await deleteAnnouncement({ id }); if (r.ok) { toast.success("Deleted"); router.refresh(); } else toast.error(r.error); }); }}><Trash2 /></Button>
    </div>
  );
}
