import Link from "next/link";
import { LifeBuoy, MessageSquare, AlertCircle, Clock, CheckCircle2, Flame } from "lucide-react";
import { EmptyState } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { Tile } from "@/components/viz";
import { createAdminClient } from "@/lib/supabase/server";
import { categoryLabel, ticketReplies, type Ticket } from "@/lib/support/tickets";
import { cn, fromNow } from "@/lib/utils";

/** Requester names and enrolments for a list of tickets. */
export async function requesterInfo(ids: string[]) {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map<string, { name: string; email: string | null; mobile: string | null; tag: string }>();
  const db = createAdminClient();
  const [{ data: people }, { data: en }] = await Promise.all([
    db.from("profiles").select("id, full_name, email, mobile, roles").in("id", uniq),
    db.from("enrolments").select("student_id, enrolment_id, programs(code), batches(intake_label)").in("student_id", uniq),
  ]);
  const enr = new Map(((en ?? []) as unknown as { student_id: string; enrolment_id: string; programs: { code: string } | null; batches: { intake_label: string } | null }[]).map((e) => [e.student_id, `${e.programs?.code ?? ""} ${e.batches?.intake_label ?? ""} · ${e.enrolment_id}`.trim()]));
  return new Map((people ?? []).map((p) => [p.id, { name: p.full_name || p.email || "User", email: p.email, mobile: p.mobile, tag: enr.get(p.id) ?? p.roles.join(", ") }]));
}

/** Ticket list used by learners, faculty, mentors, the helpdesk and admins. */
export async function TicketList({ tickets, showRequester, empty }: { tickets: Ticket[]; showRequester?: boolean; empty: string }) {
  if (!tickets.length) return <EmptyState icon={LifeBuoy} title={empty} />;
  const who = showRequester ? await requesterInfo(tickets.map((t) => t.user_id)) : null;
  return (
    <ul className="space-y-2" data-testid="ticket-list">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link href={`/helpcenter/${t.id}`} className="ssu-card flex flex-wrap items-center gap-3 p-3 transition hover:-translate-y-0.5 hover:shadow-md">
            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", t.status === "resolved" ? "bg-green/10 text-green" : t.priority === "high" ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-ink")}>{t.status === "resolved" ? <CheckCircle2 className="h-5 w-5" /> : t.priority === "high" ? <Flame className="h-5 w-5" /> : <LifeBuoy className="h-5 w-5" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{t.subject}</span>
              <span className="block truncate text-xs text-muted-foreground">{who ? <b className="font-medium text-foreground">{who.get(t.user_id)?.name ?? "User"} </b> : null}{t.ticket_no} · {categoryLabel(t.category)} · {fromNow(t.updated_at)}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><MessageSquare className="h-3.5 w-3.5" /> {ticketReplies(t).length}</span>
            <StatusBadge status={t.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TicketTiles({ tickets, base }: { tickets: Pick<Ticket, "status" | "priority">[]; base: string }) {
  const n = (s: string) => tickets.filter((t) => t.status === s).length;
  const sep = base.includes("?") ? "&" : "?";
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile icon={AlertCircle} value={n("open")} label="Open" tone={1} href={`${base}${sep}status=open`} />
      <Tile icon={Clock} value={n("in_progress")} label="In progress" tone={3} href={`${base}${sep}status=in_progress`} />
      <Tile icon={CheckCircle2} value={n("resolved")} label="Resolved" tone={4} href={`${base}${sep}status=resolved`} />
      <Tile icon={Flame} value={tickets.filter((t) => t.priority === "high" && t.status !== "resolved").length} label="High priority" tone={2} href={base} />
    </div>
  );
}
