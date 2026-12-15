import Link from "next/link";
import { Megaphone, Plus, Send, Trash2, FileText, Clock } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx, pageRange, profilesMap, spStr } from "../_components/p2-lib";
import { ActionButton, ActionDialog, FilterBar, Pager } from "../_components/p2-client";
import { AnnouncementFields } from "../_components/p2-announcement-form";
import { createAnnouncement, sendAnnouncementNow, deleteAnnouncement } from "./actions";

export default async function AnnouncementsPage({ searchParams }: PageProps<"/admin/announcements">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const scope = spStr(sp, "scope"); const state = spStr(sp, "state");
  const { page, pageSize, from, to } = pageRange(sp, 20);
  let query = admin.from("announcements").select("*, programs(code), batches(intake_label), subjects(code)", { count: "exact" });
  if (scope) query = query.eq("scope", scope as "global");
  if (state === "sent") query = query.not("sent_at", "is", null);
  if (state === "scheduled") query = query.is("sent_at", null).not("scheduled_at", "is", null);
  if (state === "draft") query = query.is("sent_at", null).is("scheduled_at", null);
  const { data: anns, count } = await query.order("created_at", { ascending: false }).range(from, to);
  const authors = await profilesMap(admin, (anns ?? []).map((a) => a.created_by));
  const [{ data: programs }, { data: batches }, { data: subjects }, { count: sentCount }, { count: schedCount }] = await Promise.all([
    admin.from("programs").select("id, code, name").order("code"),
    admin.from("batches").select("id, intake_label, program_id").order("start_date", { ascending: false }).limit(500),
    admin.from("subjects").select("id, code, name, program_id").order("code").limit(2000),
    admin.from("announcements").select("id", { count: "exact", head: true }).not("sent_at", "is", null),
    admin.from("announcements").select("id", { count: "exact", head: true }).is("sent_at", null).not("scheduled_at", "is", null),
  ]);
  return (
    <div>
      <PageHeader title="Announcements" subtitle="Dashboard, email and SMS broadcasts by program, batch or subject — send now or schedule." icon={Megaphone}
        actions={<>
          <Button asChild variant="outline"><Link href="/admin/announcements/templates"><FileText /> Notification templates</Link></Button>
          <ActionDialog title="New announcement" trigger={<Button variant="gold"><Plus /> New announcement</Button>} action={createAnnouncement} submitLabel="Save & send / schedule" wide>
            <AnnouncementFields programs={(programs ?? []).map((p) => ({ id: p.id, label: `${p.code} — ${p.name}` }))} batches={(batches ?? []).map((b) => ({ id: b.id, label: b.intake_label, parent: b.program_id }))} subjects={(subjects ?? []).map((s) => ({ id: s.id, label: `${s.code} — ${s.name}`, parent: s.program_id }))} />
          </ActionDialog>
        </>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Sent" value={sentCount ?? 0} icon={Send} tone="green" />
        <StatCard label="Scheduled (pending)" value={schedCount ?? 0} icon={Clock} tone="gold" hint="sent by the reminders job or “Send now”" />
        <StatCard label="Total" value={count ?? 0} icon={Megaphone} />
      </div>
      <FilterBar>
        <Select name="scope" defaultValue={scope} className="w-36" aria-label="Scope"><option value="">All scopes</option>{["global", "program", "batch", "subject"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Select name="state" defaultValue={state} className="w-36" aria-label="State"><option value="">Any state</option><option value="sent">Sent</option><option value="scheduled">Scheduled</option><option value="draft">Draft</option></Select>
      </FilterBar>
      {!anns?.length ? <EmptyState icon={Megaphone} title="No announcements yet" description="Create one to reach all students, a program, a batch or a subject." /> : (
        <>
          <Table>
            <THead><TR><TH>Title</TH><TH>Scope</TH><TH>Channels</TH><TH>Scheduled</TH><TH>Sent</TH><TH>By</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {anns.map((a) => {
                const tgt = a.scope === "program" ? (a.programs as unknown as { code: string } | null)?.code : a.scope === "batch" ? (a.batches as unknown as { intake_label: string } | null)?.intake_label : a.scope === "subject" ? (a.subjects as unknown as { code: string } | null)?.code : "everyone";
                return (
                  <TR key={a.id}>
                    <TD><div className="font-medium">{a.title}</div><div className="max-w-md truncate text-xs text-muted-foreground">{a.body}</div></TD>
                    <TD><StatusBadge status={a.scope} /> <span className="text-xs text-muted-foreground">{tgt}</span></TD>
                    <TD><div className="flex gap-1">{a.channels.map((c) => <Badge key={c} variant="secondary">{c}</Badge>)}</div></TD>
                    <TD className="text-xs">{a.scheduled_at ? fmtDateTime(a.scheduled_at) : "—"}</TD>
                    <TD className="text-xs">{a.sent_at ? <Badge variant="success">{fmtDateTime(a.sent_at)}</Badge> : <Badge variant="gold">pending</Badge>}</TD>
                    <TD className="text-xs">{a.created_by ? authors.get(a.created_by)?.full_name : "—"}</TD>
                    <TD className="text-right"><div className="flex justify-end gap-1">
                      {!a.sent_at ? <ActionButton size="sm" variant="outline" icon={Send} action={sendAnnouncementNow.bind(null, a.id)}>Send now</ActionButton> : null}
                      <ActionButton size="icon-sm" variant="ghost" aria-label="Delete" icon={Trash2} confirm="Delete this announcement?" action={deleteAnnouncement.bind(null, a.id)} />
                    </div></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pager page={page} pageSize={pageSize} total={count ?? 0} />
        </>
      )}
    </div>
  );
}
