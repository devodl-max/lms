"use client";
import * as React from "react";
import { Input, Field, Textarea, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const SAMPLE: Record<string, string> = { name: "Priya Sharma", program: "MBA (Online)", tracking_id: "SSU-26-AB12CD34", status: "SHORTLISTED", remark: "", amount: "25,000", due: "15 Oct 2026", receipt: "RCPT/2026/00042", enrolment_id: "SSU/OL/MBA/2026/0042", email: "ssu-ol-mba-2026-0042@srisriuniversity.edu.in", subject: "Marketing Management", time: "6:00 pm", when: "15 min", title: "Assignment 1", semester: "1", sgpa: "8.4", exam: "Term-End Dec 2026", hall_ticket: "HT/26/AB12CD/0042", mentor: "Dr. A. Mentor", contact: "mentor@srisriuniversity.edu.in", type: "provisional", url: "https://ssu.example/verify/abc123", document: "Marksheet (12th)" };

function render(t: string, vars: Record<string, string>) {
  return t.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => vars[k] ?? `{{${k}}}`);
}

/** Template fields with {{var}} hints and a live preview rendered from sample data. */
export function TemplateEditor({ initial }: { initial?: { key: string; subject: string; body: string; sms: string | null; channels: string[] } }) {
  const [subject, setSubject] = React.useState(initial?.subject ?? "");
  const [body, setBody] = React.useState(initial?.body ?? "");
  const [sms, setSms] = React.useState(initial?.sms ?? "");
  const vars = Array.from(new Set(`${subject} ${body} ${sms}`.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)?.map((m) => m.replace(/[{}\s]/g, "")) ?? []));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <Field label="Key" required hint="Used by code and jobs, e.g. fee_due"><Input name="key" defaultValue={initial?.key} readOnly={!!initial} required pattern="[a-z0-9_]{3,60}" /></Field>
        <Field label="Subject / title" required><Input name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required /></Field>
        <Field label="Body (dashboard + email)" required><Textarea name="body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} required /></Field>
        <Field label="SMS text (≤ 320 chars)"><Textarea name="sms" rows={2} maxLength={320} value={sms} onChange={(e) => setSms(e.target.value)} /></Field>
        <div>
          <Label>Default channels</Label>
          <div className="mt-2 flex flex-wrap gap-3 rounded-lg border p-2 text-sm">
            {["dashboard", "email", "sms", "push"].map((c) => <label key={c} className="flex items-center gap-2"><input type="checkbox" name="channels" value={c} defaultChecked={initial ? initial.channels.includes(c) : c !== "push"} className="h-4 w-4 accent-[var(--ssu-maroon)]" />{c}</label>)}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">Variables found: {vars.length ? vars.map((v) => <Badge key={v} variant="secondary" className="mr-1">{`{{${v}}}`}</Badge>) : "none"} · Available: {Object.keys(SAMPLE).map((k) => `{{${k}}}`).join(" ")}</div>
      </div>
      <div className="rounded-xl border bg-muted/30 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview (sample data)</div>
        <div className="rounded-lg border bg-card p-3">
          <div className="font-semibold">{render(subject, SAMPLE) || "Subject"}</div>
          <p className="mt-1 whitespace-pre-wrap text-sm">{render(body, SAMPLE) || "Body"}</p>
        </div>
        {sms ? <div className="mt-3 rounded-lg border bg-card p-3 text-sm"><div className="text-[10px] uppercase text-muted-foreground">SMS</div>{render(sms, SAMPLE)}</div> : null}
      </div>
    </div>
  );
}
