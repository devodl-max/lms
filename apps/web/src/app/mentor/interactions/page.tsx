import Link from "next/link";
import { isoToIstLocal } from "@/lib/timetable";
import type { Metadata } from "next";
import { NotebookPen, Phone, Mail, MessageSquare, Video, CheckCircle2, type LucideIcon } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { requireRole } from "@/lib/auth";
import { getLearners, interactionsFor } from "@/lib/mentor";
import { cn, fmtDateTime, titleCase } from "@/lib/utils";
import { logInteraction } from "./actions";

export const metadata: Metadata = { title: "Interactions" };
const CHANNELS: { key: string; label: string; icon: LucideIcon }[] = [{ key: "call", label: "Call", icon: Phone }, { key: "email", label: "Email", icon: Mail }, { key: "chat", label: "Chat", icon: MessageSquare }, { key: "meeting", label: "Meeting", icon: Video }];

/** Now, as an IST datetime-local value (the server may run in UTC). */
function localNow() {
  return isoToIstLocal(new Date().toISOString());
}

export default async function InteractionsPage({ searchParams }: PageProps<"/mentor/interactions">) {
  const user = await requireRole("mentor");
  const sp = await searchParams;
  const preselect = typeof sp.student === "string" ? sp.student : "";
  const [learners, interactions] = await Promise.all([getLearners(user.id), interactionsFor(user.id)]);
  const nameOf = new Map(learners.map((l) => [l.id, l.full_name]));
  const counts = CHANNELS.map((c) => ({ ...c, n: interactions.filter((i) => i.channel === c.key).length }));
  return (
    <>
      <PageHeader title="Interactions" subtitle="Every call, email, chat and meeting with your learners — the UGC mentor log." icon={NotebookPen} />
      {sp.saved ? <div className="mb-4 flex items-center gap-2 rounded-xl bg-green/10 p-3 text-sm font-semibold text-green"><CheckCircle2 className="h-4 w-4" /> Interaction logged.</div> : null}
      {typeof sp.error === "string" ? <div className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{sp.error}</div> : null}
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <form action={logInteraction} className="space-y-3 rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="font-display text-lg font-semibold">Log interaction</h2>
          <Field label="Learner" required>
            <Select name="studentId" defaultValue={preselect} required>
              <option value="">Choose…</option>
              {learners.map((l) => <option key={l.id} value={l.id}>{l.full_name}{l.enrolment ? ` · ${l.enrolment.enrolment_id}` : ""}</option>)}
            </Select>
          </Field>
          <Field label="Channel" required>
            <div className="grid grid-cols-4 gap-1.5">
              {CHANNELS.map((c, i) => (
                <label key={c.key} className="cursor-pointer">
                  <input type="radio" name="channel" value={c.key} defaultChecked={i === 0} className="peer sr-only" />
                  <span className="flex flex-col items-center gap-1 rounded-xl border p-2 text-xs font-medium peer-checked:border-primary peer-checked:bg-primary/5 peer-checked:text-primary peer-focus-visible:ring-2"><c.icon className="h-5 w-5" />{c.label}</span>
                </label>
              ))}
            </div>
          </Field>
          <Field label="When" required><Input type="datetime-local" name="occurredAt" defaultValue={localNow()} required /></Field>
          <Field label="Note" required><Textarea name="note" rows={4} placeholder="Summary, follow-ups, next steps…" required /></Field>
          <Button type="submit" className="w-full" disabled={learners.length === 0}><NotebookPen /> Save</Button>
          {learners.length === 0 ? <p className="text-xs text-muted-foreground">You have no learners assigned yet.</p> : null}
        </form>
        <div>
          <div className="mb-4 grid grid-cols-4 gap-2">
            {counts.map((c) => <div key={c.key} className="ssu-card flex items-center gap-2 p-3"><c.icon className="h-5 w-5 text-primary" /><div><div className="text-lg font-bold leading-none">{c.n}</div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">{c.label}s</div></div></div>)}
          </div>
          {interactions.length === 0 ? (
            <EmptyState icon={NotebookPen} title="No interactions logged yet" description="Use the form to record your first mentor interaction." />
          ) : (
            <Table>
              <THead><TR><TH>When</TH><TH>Learner</TH><TH>Channel</TH><TH>Note</TH></TR></THead>
              <TBody>
                {interactions.map((it) => { const C = CHANNELS.find((c) => c.key === it.channel)?.icon ?? NotebookPen; return (
                  <TR key={it.id}>
                    <TD className="whitespace-nowrap text-xs">{fmtDateTime(it.occurred_at)}</TD>
                    <TD><Link href={`/mentor/learners/${it.student_id}`} className="font-medium text-primary hover:underline">{nameOf.get(it.student_id) ?? "Learner"}</Link></TD>
                    <TD><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", it.escalated ? "bg-destructive/10 text-destructive" : "bg-sand text-maroon")}><C className="h-3 w-3" />{titleCase(it.channel)}</span></TD>
                    <TD className="max-w-md text-sm">{it.note}</TD>
                  </TR>
                ); })}
              </TBody>
            </Table>
          )}
        </div>
      </div>
    </>
  );
}
