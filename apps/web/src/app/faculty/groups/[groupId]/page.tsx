import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/primitives";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { renderMarkdown } from "@/lib/markdown";
import { ChatPanel } from "@/app/student/_components/chat-panel";

export const metadata: Metadata = { title: "Group" };
export const dynamic = "force-dynamic";

/** A group seen by a faculty member of it: live group chat (same room as the learners), members and wiki. */
export default async function FacultyGroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const user = await requireRole(["faculty", "admin", "super_admin"]);
  const { groupId } = await params;
  const admin = createAdminClient();
  const [{ data: g }, { data: members }, { data: wiki }] = await Promise.all([
    admin.from("groups").select("id, name, type").eq("id", groupId).maybeSingle(),
    admin.from("group_members").select("user_id, role").eq("group_id", groupId),
    admin.from("wikis").select("title, body, version").eq("group_id", groupId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!g) notFound();
  const isAdmin = user.roles.some((r) => r === "admin" || r === "super_admin");
  if (!isAdmin && !(members ?? []).some((m) => m.user_id === user.id)) notFound();
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: people } = ids.length ? await admin.from("profiles").select("id, full_name, photo_url, roles").in("id", ids).order("full_name") : { data: [] as { id: string; full_name: string; photo_url: string | null; roles: string[] }[] };
  const staffIds = (people ?? []).filter((p) => (p.roles as string[]).some((r) => ["faculty", "mentor", "admin", "super_admin"].includes(r))).map((p) => p.id);
  return (
    <div>
      <PageHeader title={g.name} subtitle={`${g.type} group · ${ids.length} members`} icon={Users} crumbs={[{ label: "Groups", href: "/faculty/groups" }, { label: g.name }]} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <ChatPanel room={`group:${groupId}`} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title="Group chat" facultyIds={staffIds} height="h-[480px]" />
          {wiki?.body ? <Card><CardHeader><CardTitle className="text-base">{wiki.title} <span className="text-xs font-normal text-muted-foreground">v{wiki.version}</span></CardTitle></CardHeader><CardContent><div className="prose prose-sm max-w-none text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(wiki.body) }} /></CardContent></Card> : null}
        </div>
        <Card>
          <CardHeader><CardTitle className="text-base">Members</CardTitle></CardHeader>
          <CardContent><ul className="space-y-2" data-testid="group-members">{(people ?? []).map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm"><Avatar size="sm" src={p.photo_url} name={p.full_name} /><span className="flex-1">{p.full_name}</span>{staffIds.includes(p.id) ? <span className="rounded-full bg-gold/20 px-2 text-[10px] font-semibold">staff</span> : null}</li>
          ))}</ul></CardContent>
        </Card>
      </div>
    </div>
  );
}
