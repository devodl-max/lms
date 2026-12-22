import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LifeBuoy, Send, CheckCircle2, RotateCcw, UserRound, Mail, Phone } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/blocks";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/primitives";
import { Select, Textarea } from "@/components/ui/input";
import { cn, fmtDateTime } from "@/lib/utils";
import { categoryLabel, isAgent, ticketAccess, ticketReplies } from "@/lib/support/tickets";
import { SubmitButton } from "../../student/_components/submit-button";
import { requesterInfo } from "../_components";
import { answerTicket, manageTicket } from "../actions";

export const metadata: Metadata = { title: "Ticket" };
export const dynamic = "force-dynamic";

/** One ticket as a conversation. Who may read or answer is decided by ticketAccess. */
export default async function TicketPage({ params, searchParams }: { params: Promise<{ ticketId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { ticketId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(ticketId)) notFound();
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("*").eq("id", ticketId).maybeSingle();
  if (!t) notFound();
  const access = await ticketAccess(user, t);
  if (!access.view) notFound();
  const replies = ticketReplies(t);
  const agent = isAgent(user);
  const [who, { data: staff }, { data: subject }] = await Promise.all([
    requesterInfo([t.user_id, ...(t.assigned_to ? [t.assigned_to] : [])]),
    agent ? db.from("profiles").select("id, full_name, roles").overlaps("roles", ["helpdesk", "faculty", "admin", "super_admin"]).eq("is_active", true).order("full_name").limit(300) : Promise.resolve({ data: [] as { id: string; full_name: string; roles: string[] }[] }),
    t.subject_id ? db.from("subjects").select("code, name").eq("id", t.subject_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const by = who.get(t.user_id);
  const own = t.user_id === user.id;
  const thread = [{ by: t.user_id, by_name: by?.name, role: "requester", body: t.body, at: t.created_at }, ...replies];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.subject} subtitle={`${t.ticket_no} · ${categoryLabel(t.category)}${subject ? ` · ${subject.code} ${subject.name}` : ""}`} icon={LifeBuoy} crumbs={[{ label: "Helpcenter and Support", href: `/helpcenter?tab=${own ? "tickets" : "team"}` }, { label: t.ticket_no ?? "Ticket" }]} actions={<StatusBadge status={t.status} className="border-white/30 bg-white/15 text-white" />} />
      {sp.created ? <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-green/10 px-3 py-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Ticket {t.ticket_no} is with us. We have emailed you the number.</p> : null}
      {typeof sp.error === "string" ? <p role="alert" className="mb-4 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{sp.error}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <div className="space-y-3">
          <ol className="space-y-3" data-testid="ticket-thread">
            {thread.map((r, i) => {
              const mine = r.by === user.id, staffSide = r.role !== "requester" && r.by !== t.user_id;
              return (
                <li key={i} className={cn("flex gap-2", mine && "flex-row-reverse")}>
                  <Avatar size="sm" name={r.by_name ?? "User"} />
                  <div className={cn("max-w-[85%] rounded-2xl border p-3 text-sm", mine ? "bg-primary/10" : staffSide ? "border-gold/50 bg-gold/10" : "bg-card")}>
                    <div className="mb-1 text-[11px] text-muted-foreground"><b className="text-foreground">{mine ? "You" : r.by_name ?? "User"}</b> · {fmtDateTime(r.at)}</div>
                    <p className="whitespace-pre-wrap break-words">{r.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          {access.answer ? (
            <form action={answerTicket} className="ssu-card space-y-2 p-3">
              <input type="hidden" name="id" value={t.id} />
              <Textarea name="body" required rows={3} aria-label="Reply" placeholder={t.status === "resolved" && own ? "Still need help? Reply to reopen." : "Write a reply…"} />
              <div className="flex flex-wrap items-center justify-end gap-3">
                {access.manage ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="resolve" value="1" className="h-4 w-4 accent-[var(--ssu-maroon)]" /> Resolve with this reply</label> : null}
                <SubmitButton><Send /> Send reply</SubmitButton>
              </div>
            </form>
          ) : <p className="text-center text-xs text-muted-foreground">You can read this ticket. The teacher or the helpdesk replies.</p>}
        </div>
        <aside className="space-y-3">
          {!own ? (
            <div className="ssu-card space-y-1.5 p-3 text-sm" data-testid="ticket-requester">
              <div className="flex items-center gap-2 font-semibold"><UserRound className="h-4 w-4 text-primary" /> {by?.name}</div>
              <div className="text-xs text-muted-foreground">{by?.tag}</div>
              {by?.email ? <a className="flex items-center gap-1.5 truncate text-xs text-primary hover:underline" href={`mailto:${by.email}`}><Mail className="h-3.5 w-3.5" /> {by.email}</a> : null}
              {by?.mobile ? <a className="flex items-center gap-1.5 text-xs text-primary hover:underline" href={`tel:${by.mobile}`}><Phone className="h-3.5 w-3.5" /> {by.mobile}</a> : null}
            </div>
          ) : null}
          <div className="ssu-card space-y-2 p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">With</span><b>{t.assigned_to ? who.get(t.assigned_to)?.name : "Helpdesk"}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Priority</span><Badge variant={t.priority === "high" ? "destructive" : "muted"}>{t.priority}</Badge></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Raised</span><span>{fmtDateTime(t.created_at)}</span></div>
          </div>
          {access.manage ? (
            <form action={manageTicket} className="ssu-card space-y-2 p-3">
              <input type="hidden" name="id" value={t.id} />
              <Select name="status" defaultValue={t.status} aria-label="Status"><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></Select>
              <Select name="priority" defaultValue={t.priority} aria-label="Priority"><option value="low">Low priority</option><option value="normal">Normal priority</option><option value="high">High priority</option></Select>
              {agent ? <Select name="assigned_to" defaultValue={t.assigned_to ?? ""} aria-label="Assign to"><option value="">Helpdesk queue</option>{(staff ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.roles[0]})</option>)}</Select> : null}
              <SubmitButton variant="outline" className="w-full"><RotateCcw /> Update</SubmitButton>
            </form>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
