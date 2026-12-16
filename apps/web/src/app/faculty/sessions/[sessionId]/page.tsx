import { notFound } from "next/navigation";
import Link from "next/link";
import { Video, ExternalLink, ClipboardCheck, MessageSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireFaculty } from "@/lib/faculty/guard";
import { PageHeader, StatCard, LinkButton } from "@/components/ui/blocks";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/utils";
import { recordingHref } from "@/lib/content/recording";
import { ChatBox } from "./chat-box";

export default async function SessionDetailPage({ params }: PageProps<"/faculty/sessions/[sessionId]">) {
  const { sessionId } = await params;
  const user = await requireFaculty();
  const supabase = await createClient();
  const { data: s } = await supabase.from("sessions").select("*, subject:subjects(code, name), batch_semester:batch_semesters(batch_id, batch:batches(intake_label))").eq("id", sessionId).maybeSingle();
  if (!s || (s.faculty_id !== user.id && !user.roles.includes("super_admin"))) notFound();
  const [{ data: chat }, { count: present }, { count: total }] = await Promise.all([
    supabase.from("session_chat").select("id, message, created_at, user_id, user:profiles(full_name, roles)").eq("session_id", sessionId).order("created_at").limit(500),
    supabase.from("attendance").select("id", { count: "exact", head: true }).eq("session_id", sessionId).eq("present", true),
    supabase.from("attendance").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
  ]);
  const now = Date.now();
  const live = new Date(s.starts_at).getTime() <= now && new Date(s.ends_at).getTime() >= now;
  return (
    <div>
      <PageHeader title={s.title ?? s.subject?.name ?? "Session"} subtitle={`${s.subject?.code} · ${s.batch_semester?.batch?.intake_label ?? ""} · ${fmtDateTime(s.starts_at)} – ${fmtDateTime(s.ends_at)}${s.is_guest_session ? ` · Guest: ${s.guest_name}` : ""}`} icon={Video} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Sessions", href: "/faculty/sessions" }, { label: "Session" }]}
        actions={<>{live ? <Badge variant="success">Live now</Badge> : <StatusBadge status={s.status} />}{s.join_url ? <Button asChild size="sm" variant="gold"><a href={s.join_url} target="_blank" rel="noreferrer"><ExternalLink /> Join as co-organiser</a></Button> : null}<LinkButton href={`/faculty/sessions/${s.id}/attendance`} size="sm" variant="outline"><ClipboardCheck /> Attendance</LinkButton></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Provider" value={<span className="text-base">{s.provider}</span>} icon={Video} tone="muted" />
        <StatCard label="Attendance" value={`${present ?? 0} / ${total ?? 0}`} icon={ClipboardCheck} tone="green" />
        <StatCard label="Chat messages" value={chat?.length ?? 0} icon={MessageSquare} tone="gold" />
        <StatCard label="Recording" value={s.recording_url ? <Link href={recordingHref(s.id, s.recording_url)!} target="_blank" className="text-base text-primary underline">Watch</Link> : <span className="text-base text-muted-foreground">none</span>} icon={Video} />
      </div>
      <ChatBox sessionId={s.id} me={user.id} live={live} initial={(chat ?? []).map((c) => ({ id: c.id, message: c.message, created_at: c.created_at, user_id: c.user_id, name: c.user?.full_name ?? "User", staff: (c.user?.roles ?? []).some((r) => r !== "student" && r !== "applicant") }))} />
    </div>
  );
}
