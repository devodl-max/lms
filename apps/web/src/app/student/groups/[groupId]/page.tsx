import Link from "next/link";
import type { DirectoryRow } from "@/lib/directory";
import { notFound } from "next/navigation";
import { Users, BookOpenText, History, FolderOpen, StickyNote, MessageSquare, Save, RotateCcw, FileText, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent, Avatar } from "@/components/ui/primitives";
import { Input, Textarea, Field } from "@/components/ui/input";
import { renderMarkdown } from "@/lib/markdown";
import { fmtDateTime, fromNow } from "@/lib/utils";
import { getStudentContext } from "../../_lib/data";
import { ChatPanel } from "../../_components/chat-panel";
import { SubmitButton } from "../../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../../_components/misc";
import { saveWiki, restoreWikiRevision, addGroupNote } from "../actions";

export default async function GroupPage({ params }: PageProps<"/student/groups/[groupId]">) {
  const { groupId } = await params;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const { data: g } = await supabase.from("groups").select("*").eq("id", groupId).maybeSingle();
  if (!g) notFound();
  const [{ data: members }, { data: wiki }, { data: notes }] = await Promise.all([
    supabase.from("group_members").select("user_id, role, joined_at").eq("group_id", groupId),
    supabase.from("wikis").select("*").eq("group_id", groupId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("forum_threads").select("id, title, body, author_id, created_at, reply_count").eq("group_id", groupId).order("created_at", { ascending: false }).limit(20),
  ]);
  const isMember = (members ?? []).some((m) => m.user_id === user.id);
  if (!isMember && g.type !== "community") notFound();
  const memberIds = (members ?? []).map((m) => m.user_id);
  const [{ data: people }, { data: revisions }, filesRes] = await Promise.all([
    memberIds.length ? supabase.from("directory").select("id, full_name, photo_url, roles").in("id", memberIds).overrideTypes<DirectoryRow[], { merge: false }>() : Promise.resolve({ data: [] as { id: string; full_name: string; photo_url: string | null; roles: string[] }[] }),
    wiki ? supabase.from("wiki_revisions").select("id, version, edited_by, created_at").eq("wiki_id", wiki.id).order("version", { ascending: false }).limit(20) : Promise.resolve({ data: [] as { id: string; version: number; edited_by: string | null; created_at: string }[] }),
    supabase.storage.from("submissions").list(`group-${groupId}`, { limit: 50, sortBy: { column: "created_at", order: "desc" } }),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, p] as const));
  const files = (filesRes.data ?? []).filter((f) => f.name && !f.name.startsWith("."));
  const fileLinks = await Promise.all(files.map(async (f) => {
    const { data } = await supabase.storage.from("submissions").createSignedUrl(`group-${groupId}/${f.name}`, 3600);
    return [f.name, data?.signedUrl ?? null] as const;
  }));
  const links = new Map(fileLinks);
  const facultyIds = (people ?? []).filter((p) => (p.roles as string[]).some((r) => ["faculty", "mentor", "admin", "super_admin"].includes(r))).map((p) => p.id);

  return (
    <div>
      <PageHeader title={g.name} subtitle={`${g.type.replace(/\b\w/g, (c) => c.toUpperCase())} group · ${memberIds.length} members`} icon={Users} crumbs={[{ label: "Groups", href: "/student/groups" }, { label: g.name }]} />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      {!isMember ? <div className="mb-4 rounded-xl border bg-gold/10 px-4 py-2 text-sm">You are viewing this community as a guest. <Link href="/student/groups" className="underline">Join it</Link> to chat and edit the wiki.</div> : null}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Tabs defaultValue="wiki">
            <TabsList className="w-full justify-start">
              <TabsTrigger value="wiki"><BookOpenText /> Wiki</TabsTrigger>
              <TabsTrigger value="files"><FolderOpen /> Files</TabsTrigger>
              <TabsTrigger value="notes"><StickyNote /> Breakout notes</TabsTrigger>
              <TabsTrigger value="members"><Users /> Members</TabsTrigger>
            </TabsList>

            <TabsContent value="wiki">
              <Card>
                <CardHeader><CardTitle className="text-base">{wiki?.title ?? "Group wiki"}</CardTitle><CardDescription>{wiki ? `Version ${wiki.version} · updated ${fromNow(wiki.updated_at)} by ${who.get(wiki.updated_by ?? "")?.full_name ?? "member"}` : "Collaborative document — Markdown supported."}</CardDescription></CardHeader>
                <CardContent className="space-y-4">
                  {wiki?.body ? <div className="rounded-xl border bg-muted/30 p-4 text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(wiki.body) }} /> : <p className="text-sm text-muted-foreground">Nothing written yet.</p>}
                  {isMember && !readOnly ? (
                    <details className="rounded-xl border p-3" open={!wiki}>
                      <summary className="cursor-pointer text-sm font-semibold">{wiki ? "Edit wiki" : "Start the wiki"}</summary>
                      <form action={saveWiki} className="mt-3 space-y-3">
                        <input type="hidden" name="group_id" value={groupId} />
                        {wiki ? <input type="hidden" name="wiki_id" value={wiki.id} /> : null}
                        <Field label="Title"><Input name="title" defaultValue={wiki?.title ?? `${g.name} wiki`} maxLength={200} /></Field>
                        <Field label="Content (Markdown)" hint="Headings (#), lists (-), **bold**, links. Every save keeps a revision."><Textarea name="body" rows={12} defaultValue={wiki?.body ?? ""} className="font-mono text-xs" /></Field>
                        <SubmitButton><Save /> Save version {wiki ? wiki.version + 1 : 1}</SubmitButton>
                      </form>
                    </details>
                  ) : null}
                  {revisions?.length ? (
                    <div>
                      <div className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-muted-foreground"><History className="h-3.5 w-3.5" /> Revision history</div>
                      <ul className="divide-y rounded-xl border text-sm">
                        {revisions.map((r) => (
                          <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                            <Pill>v{r.version}</Pill>
                            <span className="flex-1 text-xs text-muted-foreground">{who.get(r.edited_by ?? "")?.full_name ?? "member"} · {fmtDateTime(r.created_at)}</span>
                            {isMember && !readOnly ? <form action={restoreWikiRevision}><input type="hidden" name="group_id" value={groupId} /><input type="hidden" name="revision_id" value={r.id} /><SubmitButton size="sm" variant="ghost"><RotateCcw /> Restore</SubmitButton></form> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="files">
              <Card>
                <CardHeader><CardTitle className="text-base">Project files</CardTitle><CardDescription>Shared files uploaded by faculty or members live in <code className="rounded bg-muted px-1">submissions/group-{groupId.slice(0, 8)}…</code></CardDescription></CardHeader>
                <CardContent>
                  {files.length === 0 ? <EmptyState icon={FolderOpen} title="No files yet" description="Project submissions and shared resources appear here." className="py-8" /> : (
                    <ul className="divide-y rounded-xl border text-sm">
                      {files.map((f) => (
                        <li key={f.name} className="flex items-center gap-3 px-3 py-2">
                          <FileText className="h-4 w-4 text-gold" />
                          <span className="min-w-0 flex-1 truncate">{f.name}</span>
                          <span className="text-xs text-muted-foreground">{f.metadata?.size ? `${Math.round(Number(f.metadata.size) / 1024)} KB` : ""}</span>
                          {links.get(f.name) ? <LinkButton href={links.get(f.name)!} size="sm" variant="outline">Open</LinkButton> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="notes">
              <Card>
                <CardHeader><CardTitle className="text-base">Breakout & project notes</CardTitle><CardDescription>Minutes of breakout rooms, task lists and decisions.</CardDescription></CardHeader>
                <CardContent className="space-y-3">
                  {(notes ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No notes yet.</p> : (notes ?? []).map((n) => (
                    <Link key={n.id} href={`/student/forums/${n.id}`} className="block rounded-xl border p-3 hover:bg-muted/50">
                      <div className="font-medium">{n.title}</div>
                      <div className="text-xs text-muted-foreground">{who.get(n.author_id)?.full_name ?? "member"} · {fromNow(n.created_at)} · {n.reply_count} replies</div>
                      {n.body ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{n.body}</p> : null}
                    </Link>
                  ))}
                  {isMember && !readOnly ? (
                    <form action={addGroupNote} className="space-y-2 rounded-xl border p-3">
                      <input type="hidden" name="group_id" value={groupId} />
                      <Field label="Note title" required><Input name="title" required maxLength={200} placeholder="Breakout room 2 — summary" /></Field>
                      <Field label="Details"><Textarea name="body" rows={3} maxLength={5000} /></Field>
                      <SubmitButton size="sm"><Plus /> Add note</SubmitButton>
                    </form>
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="members">
              <div className="grid gap-2 sm:grid-cols-2">
                {(members ?? []).map((m) => {
                  const p = who.get(m.user_id);
                  const staff = (p?.roles ?? []).some((r) => ["faculty", "mentor", "admin", "super_admin"].includes(r));
                  return (
                    <div key={m.user_id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                      <Avatar src={p?.photo_url} name={p?.full_name} size="sm" />
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{p?.full_name ?? "Member"}{m.user_id === user.id ? " (you)" : ""}</div><div className="text-[11px] text-muted-foreground">{m.role} · joined {fromNow(m.joined_at)}</div></div>
                      {staff ? <Pill tone="gold">Staff</Pill> : null}
                    </div>
                  );
                })}
              </div>
            </TabsContent>
          </Tabs>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2 font-display font-semibold"><MessageSquare className="h-4 w-4 text-primary" /> Group chat</div>
          <ChatPanel room={`group:${groupId}`} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title={g.name} facultyIds={facultyIds} readOnly={readOnly || !isMember} height="h-[560px]" />
        </div>
      </div>
    </div>
  );
}
