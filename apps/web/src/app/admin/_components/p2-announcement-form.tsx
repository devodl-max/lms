"use client";
import * as React from "react";
import { Input, Field, Select, Textarea, Label } from "@/components/ui/input";

export type Opt = { id: string; label: string; parent?: string };

/** Fields for the announcement dialog: scope-dependent target pickers, channels, send now / schedule. */
export function AnnouncementFields({ programs, batches, subjects }: { programs: Opt[]; batches: Opt[]; subjects: Opt[] }) {
  const [scope, setScope] = React.useState("global");
  const [program, setProgram] = React.useState("");
  const [mode, setMode] = React.useState("now");
  const batchOpts = batches.filter((b) => !program || b.parent === program);
  const subjectOpts = subjects.filter((s) => !program || s.parent === program);
  return (
    <div className="space-y-4">
      <Field label="Title" required><Input name="title" required maxLength={160} /></Field>
      <Field label="Message" required><Textarea name="body" required maxLength={4000} rows={5} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Scope" required>
          <Select name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="global">Global (all active users)</option><option value="program">Program</option><option value="batch">Batch</option><option value="subject">Subject</option>
          </Select>
        </Field>
        {scope !== "global" ? (
          <Field label="Program" required>
            <Select name="program_id" value={program} onChange={(e) => setProgram(e.target.value)} required>
              <option value="">Select program</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          </Field>
        ) : null}
        {scope === "batch" ? <Field label="Batch" required><Select name="batch_id" required defaultValue=""><option value="">Select batch</option>{batchOpts.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></Field> : null}
        {scope === "subject" ? <Field label="Subject" required><Select name="subject_id" required defaultValue=""><option value="">Select subject</option>{subjectOpts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field> : null}
      </div>
      <div>
        <Label>Channels</Label>
        <div className="mt-2 flex flex-wrap gap-3 rounded-lg border p-2 text-sm">
          {[["dashboard", "Dashboard", true], ["email", "Email", true], ["sms", "SMS", false], ["push", "Push", false]].map(([v, l, d]) => (
            <label key={String(v)} className="flex items-center gap-2"><input type="checkbox" name="channels" value={String(v)} defaultChecked={!!d} disabled={v === "dashboard"} className="h-4 w-4 accent-[var(--ssu-maroon)]" />{l}</label>
          ))}
          <input type="hidden" name="channels" value="dashboard" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Delivery" required><Select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}><option value="now">Send now</option><option value="schedule">Schedule</option></Select></Field>
        {mode === "schedule" ? <Field label="Send at" required><Input type="datetime-local" name="scheduled_at" required /></Field> : null}
      </div>
    </div>
  );
}
