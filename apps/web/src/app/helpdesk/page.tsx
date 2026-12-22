import type { Metadata } from "next";
import { Headset, Search } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/blocks";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { BarList } from "@/components/viz";
import { categoryLabel, listTickets, TICKET_CATEGORIES } from "@/lib/support/tickets";
import { TicketList, TicketTiles } from "../helpcenter/_components";

export const metadata: Metadata = { title: "Helpdesk" };
export const dynamic = "force-dynamic";

/** Helpdesk workspace: the whole ticket queue, open and high-priority work first. */
export default async function HelpdeskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole(["helpdesk", "admin"]);
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const all = await listTickets(user, "team", { limit: 1000 });
  const q = s("q").toLowerCase();
  const rank = (t: (typeof all)[number]) => (t.status === "resolved" ? 3 : t.priority === "high" ? 0 : t.status === "open" ? 1 : 2);
  const rows = all.filter((t) => (!s("status") || t.status === s("status")) && (!s("category") || t.category === s("category")) && (!q || `${t.ticket_no} ${t.subject} ${t.body}`.toLowerCase().includes(q))).sort((a, b) => rank(a) - rank(b) || b.updated_at.localeCompare(a.updated_at));
  const open = all.filter((t) => t.status !== "resolved");
  const byCat = [...new Set(open.map((t) => t.category))].map((c) => ({ label: categoryLabel(c), value: open.filter((t) => t.category === c).length })).sort((a, b) => b.value - a.value);
  return (
    <div>
      <PageHeader title="Helpdesk" subtitle={`${open.length} waiting for an answer`} icon={Headset} image="/brand/ssu-iconic-building-wide.webp" />
      <TicketTiles tickets={all} base="/helpdesk" />
      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <div>
          <form className="ssu-card mb-3 flex flex-wrap items-center gap-2 p-2">
            <Input name="q" defaultValue={s("q")} placeholder="Ticket number or words" aria-label="Search" className="w-56 flex-1" />
            <Select name="status" defaultValue={s("status")} aria-label="Status" className="w-36"><option value="">Any status</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></Select>
            <Select name="category" defaultValue={s("category")} aria-label="Category" className="w-44"><option value="">Any topic</option>{TICKET_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>
            <Button type="submit" variant="outline"><Search /> Find</Button>
          </form>
          <TicketList tickets={rows.slice(0, 100)} showRequester empty="Queue is clear" />
        </div>
        <aside className="ssu-card h-fit p-4"><h2 className="mb-3 font-display text-lg font-semibold">Open by topic</h2><BarList rows={byCat} empty="Nothing open." /></aside>
      </div>
    </div>
  );
}
