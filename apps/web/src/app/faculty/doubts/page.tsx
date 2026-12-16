import type { Metadata } from "next";
import Link from "next/link";
import { MessagesSquare, BookOpen, Users } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { parseDoubtRoom } from "@/lib/chat/threads";
import { ChatPanel } from "@/app/student/_components/chat-panel";
import { cn, fmtDateTime } from "@/lib/utils";
import { replyDoubt } from "./actions";

export const metadata: Metadata = { title: "Doubts" };
export const dynamic = "force-dynamic";

type Thread = {
  room: string; itemId: string; studentId: string; last: { body: string; created_at: string; sender_id: string }; count: number; unread: number;
  student: string; enrolment: string | null; batch: string; subject: string; subjectId: string; chapter: string; video: string;
};

/**
 * Faculty doubt inbox: every learner question asked beside a video, one private thread per learner and video.
 * Faculty see threads for the subjects they teach (admins see all), with the learner's name, enrolment ID,
 * batch, subject, chapter and video, and reply in place.
 */
export default async function DoubtsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole(["faculty", "admin", "super_admin"]);
  const sp = await searchParams;
  const selected = typeof sp.room === "string" ? sp.room : undefined;
  const admin = createAdminClient();
  const isAdmin = user.roles.some((r) => r === "admin" || r === "super_admin");

  const { data: sf } = isAdmin ? { data: null } : await admin.from("subject_faculty").select("subject_id").eq("faculty_id", user.id);
  const mySubjects = new Set((sf ?? []).map((r) => r.subject_id));

  const { data: msgs } = await admin.from("chat_messages").select("room, sender_id, body, created_at").like("room", "doubt:%").order("created_at", { ascending: false }).limit(2000);
  const byRoom = new Map<string, { last: Thread["last"]; count: number; all: { sender_id: string; created_at: string }[] }>();
  for (const m of msgs ?? []) {
    const r = byRoom.get(m.room);
    if (r) { r.count++; r.all.push(m); } else byRoom.set(m.room, { last: m, count: 1, all: [m] });
  }
  const rooms = [...byRoom.keys()].map((room) => ({ room, ...parseDoubtRoom(room)! })).filter((r) => r.itemId);
  const itemIds = [...new Set(rooms.map((r) => r.itemId))];
  const studentIds = [...new Set(rooms.map((r) => r.studentId))];
  const [{ data: items }, { data: people }, { data: enrols }, { data: reads }] = await Promise.all([
    itemIds.length ? admin.from("content_items").select("id, title, chapter:chapters!inner(title, module:modules!inner(subject:subjects!inner(id, code, name)))").in("id", itemIds) : Promise.resolve({ data: [] as never[] }),
    studentIds.length ? admin.from("profiles").select("id, full_name").in("id", studentIds) : Promise.resolve({ data: [] as never[] }),
    studentIds.length ? admin.from("enrolments").select("student_id, enrolment_id, current_semester, batches(intake_label), programs(code)").in("student_id", studentIds) : Promise.resolve({ data: [] as never[] }),
    admin.from("chat_reads").select("room, read_at").eq("user_id", user.id),
  ]);
  type ItemRow = { id: string; title: string; chapter: { title: string; module: { subject: { id: string; code: string; name: string } } } };
  const itemMap = new Map(((items ?? []) as unknown as ItemRow[]).map((i) => [i.id, i]));
  const nameMap = new Map((people ?? []).map((p) => [p.id, p.full_name]));
  type EnrolRow = { student_id: string; enrolment_id: string; current_semester: number; batches: { intake_label: string } | null; programs: { code: string } | null };
  const enrolMap = new Map(((enrols ?? []) as unknown as EnrolRow[]).map((e) => [e.student_id, e]));
  const readMap = new Map((reads ?? []).map((r) => [r.room, r.read_at]));

  const threads: Thread[] = rooms.flatMap(({ room, itemId, studentId }) => {
    const it = itemMap.get(itemId);
    if (!it) return [];
    const subj = it.chapter.module.subject;
    if (!isAdmin && !mySubjects.has(subj.id)) return [];
    const r = byRoom.get(room)!;
    const readAt = readMap.get(room);
    const e = enrolMap.get(studentId);
    return [{
      room, itemId, studentId, last: r.last, count: r.count,
      unread: r.all.filter((m) => m.sender_id === studentId && (!readAt || m.created_at > readAt)).length,
      student: nameMap.get(studentId) ?? "Learner", enrolment: e?.enrolment_id ?? null,
      batch: [e?.programs?.code, e?.batches?.intake_label, e?.current_semester ? `Sem ${e.current_semester}` : null].filter(Boolean).join(" · ") || "—",
      subject: `${subj.code} · ${subj.name}`, subjectId: subj.id, chapter: it.chapter.title, video: it.title,
    }];
  }).sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || b.last.created_at.localeCompare(a.last.created_at));

  const active = threads.find((t) => t.room === selected) ?? null;
  if (active) await admin.from("chat_reads").upsert({ room: active.room, user_id: user.id, read_at: new Date().toISOString() });
  const totalUnread = threads.reduce((s, t) => s + t.unread, 0);

  return (
    <div>
      <PageHeader title="Doubts" subtitle={`Questions learners asked beside your videos. Each thread is private between the learner and faculty.${totalUnread ? ` ${totalUnread} unread.` : ""}`} icon={MessagesSquare} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Doubts" }]} />
      {threads.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="No doubts yet" description="When a learner asks a question beside one of your videos, it appears here and you get a notification and an email." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_1fr]">
          <ul className="space-y-2" data-testid="doubt-threads">
            {threads.map((t) => (
              <li key={t.room}>
                <Link href={`/faculty/doubts?room=${encodeURIComponent(t.room)}`} className={cn("block rounded-xl border bg-card p-3 text-sm transition hover:border-primary", active?.room === t.room && "border-primary ring-1 ring-primary")}>
                  <div className="flex items-center gap-2"><span className="font-semibold">{t.student}</span>{t.unread ? <Badge variant="default">{t.unread} new</Badge> : null}<span className="ml-auto text-[11px] text-muted-foreground">{fmtDateTime(t.last.created_at)}</span></div>
                  <div className="text-[11px] text-muted-foreground">{t.enrolment ?? "—"} · {t.batch}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">{t.subject} · {t.chapter}</div>
                  <div className="mt-1 line-clamp-2 text-muted-foreground">{t.last.sender_id === t.studentId ? "" : "You: "}{t.last.body}</div>
                </Link>
              </li>
            ))}
          </ul>
          {active ? (
            <div className="space-y-3">
              <div className="rounded-xl border bg-card p-3 text-sm" data-testid="doubt-context">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1 font-semibold"><Users className="h-4 w-4 text-primary" /> {active.student}</span>
                  <span>Enrolment: {active.enrolment ?? "—"}</span>
                  <span>Batch: {active.batch}</span>
                </div>
                <div className="mt-1 inline-flex items-center gap-1 text-muted-foreground"><BookOpen className="h-4 w-4" /> {active.subject} · Chapter: {active.chapter} · Video: {active.video}</div>
              </div>
              <ChatPanel room={active.room} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title={`Doubt thread with ${active.student}`} facultyIds={[user.id]} height="h-[520px]" sendAction={replyDoubt.bind(null, active.room)} placeholder="Type your reply…" />
            </div>
          ) : (
            <EmptyState icon={MessagesSquare} title="Select a thread" description="Pick a learner's doubt on the left to read and reply." />
          )}
        </div>
      )}
    </div>
  );
}
