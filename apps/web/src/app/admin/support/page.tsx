import { LifeBuoy, Reply, CheckCircle2, RotateCcw, Phone } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Dialog, DialogTrigger, DialogContent } from "@/components/ui/primitives";
import { fmtDateTime, safeSearch } from "@/lib/utils";
import { adminCtx, pageRange, profilesMap, spStr } from "../_components/p2-lib";
import { ActionButton, ActionDialog, ActionForm, FilterBar, Pager } from "../_components/p2-client";
import { assignTicket, replyTicket, setTicketStatus, saveHelpdesk } from "./actions";

type ReplyRow = { by?: string; by_name?: string; role?: string; body: string; at: string };
type Helpdesk = { email?: string; phone?: string; hours?: string; whatsapp?: string; escalation_email?: string; sla_hours?: number };

export default async function SupportPage({ searchParams }: PageProps<"/admin/support">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const status = spStr(sp, "status"); const category = spStr(sp, "category"); const q = safeSearch(spStr(sp, "q")); const focus = spStr(sp, "id");
  const { page, pageSize, from, to } = pageRange(sp, 25);
  let query = admin.from("support_tickets").select("*", { count: "exact" });
  if (status) query = query.eq("status", status);
  if (category) query = query.eq("category", category);
  if (q) query = query.or(`subject.ilike.%${q}%,body.ilike.%${q}%`);
  const { data: tickets, count } = await query.order("updated_at", { ascending: false }).range(from, to);
  const profiles = await profilesMap(admin, (tickets ?? []).flatMap((t) => [t.user_id, t.assigned_to]));
  const [{ data: staff }, { data: all }, { data: hd }] = await Promise.all([
    admin.from("profiles").select("id, full_name").or("roles.cs.{admin},roles.cs.{super_admin},roles.cs.{faculty},roles.cs.{mentor}").eq("is_active", true).order("full_name").limit(500),
    admin.from("support_tickets").select("status, category, created_at").limit(10000),
    admin.from("platform_settings").select("value").eq("key", "helpdesk").maybeSingle(),
  ]);
  const helpdesk = ((hd?.value ?? {}) as Helpdesk);
  const tally = (all ?? []).reduce<Record<string, number>>((a, t) => ({ ...a, [t.status]: (a[t.status] ?? 0) + 1 }), {});
  const categories = Array.from(new Set((all ?? []).map((t) => t.category))).sort();

  return (
    <div>
      <PageHeader title="Support tickets" subtitle="Technical support team queue: assign, reply, resolve. Helpdesk contacts shown on /help and the student support page." icon={LifeBuoy}
        actions={
          <ActionDialog title="Helpdesk contacts" description="Stored in platform_settings.helpdesk" trigger={<Button variant="outline"><Phone /> Helpdesk contacts</Button>} action={saveHelpdesk} submitLabel="Save">
            <Field label="Support email" required><Input type="email" name="email" defaultValue={helpdesk.email ?? "odl-support@srisriuniversity.edu.in"} required /></Field>
            <Field label="Phone" required><Input name="phone" defaultValue={helpdesk.phone ?? "+91-671-XXXXXXX"} required /></Field>
            <Field label="WhatsApp"><Input name="whatsapp" defaultValue={helpdesk.whatsapp ?? ""} /></Field>
            <Field label="Working hours" required><Input name="hours" defaultValue={helpdesk.hours ?? "Mon–Sat 9:00–18:00 IST"} required /></Field>
            <Field label="Escalation email"><Input type="email" name="escalation_email" defaultValue={helpdesk.escalation_email ?? ""} /></Field>
            <Field label="First-response SLA (hours)" required><Input type="number" name="sla_hours" min={1} max={168} defaultValue={helpdesk.sla_hours ?? 24} required /></Field>
          </ActionDialog>
        } />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Open" value={tally.open ?? 0} tone={tally.open ? "maroon" : "muted"} />
        <StatCard label="In progress" value={tally.in_progress ?? 0} tone="gold" />
        <StatCard label="Resolved" value={tally.resolved ?? 0} tone="green" />
        <StatCard label="Helpdesk" value={helpdesk.phone ?? "—"} hint={helpdesk.email} icon={Phone} tone="muted" />
      </div>
      <FilterBar>
        <Input name="q" placeholder="Subject / text" defaultValue={q} className="w-56" aria-label="Search" />
        <Select name="status" defaultValue={status} className="w-36" aria-label="Status"><option value="">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></Select>
        <Select name="category" defaultValue={category} className="w-40" aria-label="Category"><option value="">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
      </FilterBar>
      {!tickets?.length ? <EmptyState icon={LifeBuoy} title="No tickets" description="Students and staff raise tickets from their Support page." /> : (
        <>
          <Table>
            <THead><TR><TH>Ticket</TH><TH>User</TH><TH>Category</TH><TH>Status</TH><TH>Assigned to</TH><TH>Updated</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {tickets.map((t) => {
                const replies = ((t.replies as unknown) as ReplyRow[]) ?? [];
                return (
                  <TR key={t.id} className={t.id === focus ? "bg-gold/10" : undefined}>
                    <TD><div className="font-medium">{t.subject}</div><div className="max-w-md truncate text-xs text-muted-foreground">{t.body}</div><div className="text-[10px] text-muted-foreground">{replies.length} repl{replies.length === 1 ? "y" : "ies"}</div></TD>
                    <TD className="text-xs">{profiles.get(t.user_id)?.full_name ?? "—"}<div className="text-muted-foreground">{profiles.get(t.user_id)?.email}</div></TD>
                    <TD><Badge variant="secondary">{t.category}</Badge></TD>
                    <TD><StatusBadge status={t.status} /></TD>
                    <TD className="text-xs">
                      <ActionDialog title="Assign ticket" trigger={<button className="text-left hover:underline">{t.assigned_to ? profiles.get(t.assigned_to)?.full_name ?? "assigned" : <span className="text-muted-foreground">unassigned — assign</span>}</button>} action={assignTicket.bind(null, t.id)} submitLabel="Assign">
                        <Field label="Staff member"><Select name="assigned_to" defaultValue={t.assigned_to ?? ""}><option value="">— Unassigned —</option>{(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
                      </ActionDialog>
                    </TD>
                    <TD className="text-xs">{fmtDateTime(t.updated_at)}</TD>
                    <TD className="text-right"><div className="flex justify-end gap-1">
                      <Dialog>
                        <DialogTrigger asChild><Button size="sm" variant="outline"><Reply /> Reply</Button></DialogTrigger>
                        <DialogContent title={t.subject} description={`${t.category} · ${profiles.get(t.user_id)?.full_name ?? ""} · ${fmtDateTime(t.created_at)}`} wide>
                          <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border bg-muted/30 p-3 text-sm">
                            <div className="rounded-lg bg-card p-2"><div className="text-[10px] text-muted-foreground">{profiles.get(t.user_id)?.full_name} · {fmtDateTime(t.created_at)}</div><p className="whitespace-pre-wrap">{t.body}</p></div>
                            {replies.map((r, i) => <div key={i} className={`rounded-lg p-2 ${r.role === "admin" ? "bg-primary/10" : "bg-card"}`}><div className="text-[10px] text-muted-foreground">{r.by_name ?? r.role ?? "user"} · {fmtDateTime(r.at)}</div><p className="whitespace-pre-wrap">{r.body}</p></div>)}
                          </div>
                          <ActionForm action={replyTicket.bind(null, t.id)} submitLabel="Send reply">
                            <Field label="Reply" required><Textarea name="body" required rows={4} /></Field>
                            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="resolve" className="h-4 w-4 accent-[var(--ssu-maroon)]" /> Mark resolved after sending</label>
                          </ActionForm>
                        </DialogContent>
                      </Dialog>
                      {t.status !== "resolved" ? <ActionButton size="icon-sm" variant="ghost" aria-label="Resolve" icon={CheckCircle2} action={setTicketStatus.bind(null, t.id, "resolved")} /> : <ActionButton size="icon-sm" variant="ghost" aria-label="Reopen" icon={RotateCcw} action={setTicketStatus.bind(null, t.id, "open")} />}
                    </div></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pager page={page} pageSize={pageSize} total={count ?? 0} />
        </>
      )}
      <Section title="Helpdesk card (as shown to students)" className="mt-6">
        <div className="ssu-card grid gap-3 p-4 text-sm sm:grid-cols-4">
          <div><div className="text-xs text-muted-foreground">Email</div>{helpdesk.email ?? "not set"}</div>
          <div><div className="text-xs text-muted-foreground">Phone</div>{helpdesk.phone ?? "not set"}</div>
          <div><div className="text-xs text-muted-foreground">Hours</div>{helpdesk.hours ?? "not set"}</div>
          <div><div className="text-xs text-muted-foreground">First response SLA</div>{helpdesk.sla_hours ? `${helpdesk.sla_hours} h` : "not set"}</div>
        </div>
      </Section>
    </div>
  );
}
