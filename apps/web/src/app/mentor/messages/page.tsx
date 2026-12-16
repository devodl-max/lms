import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/primitives";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getLearners } from "@/lib/mentor";
import { mentorRoom } from "@/lib/chat/threads";
import { ChatPanel } from "@/app/student/_components/chat-panel";
import { cn, fmtDateTime } from "@/lib/utils";
import { messageMentee } from "./actions";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

/** Mentor inbox: one private thread per mentee. Learners with unread messages come first. */
export default async function MentorMessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("mentor");
  const sp = await searchParams;
  const learners = await getLearners(user.id);
  const admin = createAdminClient();
  const rooms = learners.map((l) => mentorRoom(user.id, l.id));
  const [{ data: msgs }, { data: reads }] = await Promise.all([
    rooms.length ? admin.from("chat_messages").select("room, sender_id, body, created_at").in("room", rooms).order("created_at", { ascending: false }).limit(3000) : Promise.resolve({ data: [] as never[] }),
    admin.from("chat_reads").select("room, read_at").eq("user_id", user.id),
  ]);
  const readMap = new Map((reads ?? []).map((r) => [r.room, r.read_at]));
  const stats = new Map<string, { last: { body: string; created_at: string; sender_id: string } | null; unread: number }>();
  for (const m of msgs ?? []) {
    const st = stats.get(m.room) ?? { last: null, unread: 0 };
    if (!st.last) st.last = m;
    const readAt = readMap.get(m.room);
    if (m.sender_id !== user.id && (!readAt || m.created_at > readAt)) st.unread++;
    stats.set(m.room, st);
  }
  const rows = learners.map((l) => ({ l, room: mentorRoom(user.id, l.id), ...(stats.get(mentorRoom(user.id, l.id)) ?? { last: null, unread: 0 }) }))
    .sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || (b.last?.created_at ?? "").localeCompare(a.last?.created_at ?? "") || a.l.full_name.localeCompare(b.l.full_name));
  const selectedId = typeof sp.student === "string" ? sp.student : rows.find((r) => r.last)?.l.id;
  const active = rows.find((r) => r.l.id === selectedId) ?? null;
  if (active) await admin.from("chat_reads").upsert({ room: active.room, user_id: user.id, read_at: new Date().toISOString() });
  const totalUnread = rows.reduce((s, r) => s + r.unread, 0);

  return (
    <div>
      <PageHeader title="Messages" subtitle={`Private messages with each of your ${learners.length} learners. You get an email when a learner writes.${totalUnread ? ` ${totalUnread} unread.` : ""}`} icon={MessageSquare} crumbs={[{ label: "Mentor", href: "/mentor" }, { label: "Messages" }]} />
      {learners.length === 0 ? <EmptyState icon={MessageSquare} title="No learners assigned" description="Learners assigned to you appear here." /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
          <ul className="max-h-[640px] space-y-1 overflow-y-auto" data-testid="mentor-threads">
            {rows.map((r) => (
              <li key={r.l.id}>
                <Link href={`/mentor/messages?student=${r.l.id}`} className={cn("flex items-center gap-2 rounded-xl border bg-card p-2 text-sm hover:border-primary", active?.l.id === r.l.id && "border-primary ring-1 ring-primary")}>
                  <Avatar size="sm" src={r.l.photo_url} name={r.l.full_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1"><span className="truncate font-medium">{r.l.full_name}</span>{r.unread ? <Badge variant="default">{r.unread}</Badge> : null}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{r.last ? `${r.last.sender_id === user.id ? "You: " : ""}${r.last.body}` : `${r.l.enrolment?.program_code ?? ""} · ${r.l.enrolment?.batch_label ?? ""}`}</div>
                  </div>
                  {r.last ? <span className="shrink-0 text-[10px] text-muted-foreground">{fmtDateTime(r.last.created_at)}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
          {active ? (
            <div className="space-y-2">
              <div className="rounded-xl border bg-card p-3 text-sm"><span className="font-semibold">{active.l.full_name}</span> · {active.l.enrolment?.enrolment_id ?? "—"} · {active.l.enrolment?.program_code} {active.l.enrolment?.batch_label} · Sem {active.l.enrolment?.current_semester ?? "—"}</div>
              <ChatPanel room={active.room} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title={`Messages with ${active.l.full_name}`} facultyIds={[user.id]} height="h-[520px]" sendAction={messageMentee.bind(null, active.l.id)} placeholder="Reply…" emptyText="No messages yet. Write to start the conversation." />
            </div>
          ) : <EmptyState icon={MessageSquare} title="Select a learner" description="Pick a learner on the left." />}
        </div>
      )}
    </div>
  );
}
