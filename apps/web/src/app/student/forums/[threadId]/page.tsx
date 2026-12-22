import { redirect } from "next/navigation";
import type { DirectoryRow } from "@/lib/directory";
import { MessageSquare, Star, Lock, ThumbsUp, Reply, Pin } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/primitives";
import { cn, fmtDateTime } from "@/lib/utils";
import { getStudentContext } from "../../_lib/data";
import { SubmitButton } from "../../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../../_components/misc";
import { replyToThread, likeItem } from "../actions";

type Post = { id: string; author_id: string; parent_id: string | null; body: string; likes: number; faculty_pinned: boolean; created_at: string };
type Person = { id: string; full_name: string; photo_url: string | null; roles: string[] };

export default async function ThreadPage({ params }: PageProps<"/student/forums/[threadId]">) {
  const { threadId } = await params;
  const { enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const { data: t } = await supabase.from("forum_threads").select("*").eq("id", threadId).maybeSingle();
  if (!t) redirect("/student/forums?gone=1"); // removed thread (e.g. from an old notification)
  const [{ data: posts }, { data: subject }] = await Promise.all([
    supabase.from("forum_posts").select("id, author_id, parent_id, body, likes, faculty_pinned, created_at").eq("thread_id", threadId).order("created_at"),
    t.subject_id ? supabase.from("subjects").select("id, code, name").eq("id", t.subject_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const ids = Array.from(new Set([t.author_id, ...(posts ?? []).map((p) => p.author_id)]));
  const { data: people } = await supabase.from("directory").select("id, full_name, photo_url, roles").in("id", ids).overrideTypes<DirectoryRow[], { merge: false }>();
  const who = new Map<string, Person>((people ?? []).map((p) => [p.id, p as Person]));
  const isStaff = (id: string) => (who.get(id)?.roles ?? []).some((r) => ["faculty", "admin", "super_admin", "mentor"].includes(r));
  const all = (posts ?? []) as Post[];
  const roots = all.filter((p) => !p.parent_id).sort((a, b) => Number(b.faculty_pinned) - Number(a.faculty_pinned) || a.created_at.localeCompare(b.created_at));
  const children = (id: string) => all.filter((p) => p.parent_id === id);

  const PostCard = ({ p, depth = 0 }: { p: Post; depth?: number }) => {
    const a = who.get(p.author_id);
    const staff = isStaff(p.author_id);
    return (
      <div className={cn(depth > 0 && "ml-6 border-l-2 border-muted pl-3")}>
        <div className={cn("rounded-2xl border bg-card p-3", p.faculty_pinned && "border-gold bg-gold/10 shadow-sm", staff && !p.faculty_pinned && "border-primary/30")}>
          <div className="flex items-center gap-2">
            <Avatar src={a?.photo_url} name={a?.full_name} size="sm" />
            <div className="min-w-0 flex-1 text-xs">
              <span className="font-semibold">{a?.full_name ?? "Member"}</span>
              {staff ? <Pill tone="gold" className="ml-1">Faculty</Pill> : null}
              {p.faculty_pinned ? <Pill tone="maroon" className="ml-1"><Pin className="h-3 w-3" /> Pinned answer</Pill> : null}
              <span className="ml-1 text-muted-foreground">· {fmtDateTime(p.created_at)}</span>
            </div>
            <form action={likeItem}><input type="hidden" name="kind" value="post" /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="thread_id" value={threadId} /><Button type="submit" size="sm" variant="ghost" aria-label="Like reply"><ThumbsUp /> {p.likes}</Button></form>
          </div>
          <div className="mt-2 whitespace-pre-wrap text-sm">{p.body}</div>
          {!readOnly && !t.locked && depth === 0 ? (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-primary"><Reply className="inline h-3 w-3" /> Reply</summary>
              <form action={replyToThread} className="mt-2 space-y-2">
                <input type="hidden" name="thread_id" value={threadId} />
                <input type="hidden" name="parent_id" value={p.id} />
                <Textarea name="body" required rows={2} maxLength={5000} placeholder="Write a reply…" aria-label="Reply" />
                <SubmitButton size="sm" variant="outline">Reply</SubmitButton>
              </form>
            </details>
          ) : null}
        </div>
        {children(p.id).map((c) => <div key={c.id} className="mt-2"><PostCard p={c} depth={depth + 1} /></div>)}
      </div>
    );
  };

  const author = who.get(t.author_id);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.title} subtitle={`${subject ? `${subject.code} · ${subject.name}` : "Group discussion"} · ${t.reply_count} replies`} icon={MessageSquare} crumbs={[{ label: "Discussion Forum", href: "/student/forums" }, { label: subject?.code ?? "Thread" }]} actions={<div className="flex gap-1">{t.pinned ? <Pill tone="gold"><Star className="h-3 w-3" /> Pinned</Pill> : null}{t.locked ? <Pill tone="red"><Lock className="h-3 w-3" /> Locked</Pill> : null}</div>} />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      <Card className="mb-4">
        <CardContent className="pt-5">
          <div className="flex items-center gap-2 text-xs">
            <Avatar src={author?.photo_url} name={author?.full_name} size="sm" />
            <span className="font-semibold">{author?.full_name ?? "Member"}</span>{isStaff(t.author_id) ? <Pill tone="gold">Faculty</Pill> : null}
            <span className="text-muted-foreground">· {fmtDateTime(t.created_at)}</span>
            <form action={likeItem} className="ml-auto"><input type="hidden" name="kind" value="thread" /><input type="hidden" name="id" value={t.id} /><input type="hidden" name="thread_id" value={t.id} /><Button type="submit" size="sm" variant="outline" aria-label="Like thread"><ThumbsUp /> {t.likes}</Button></form>
          </div>
          {t.body ? <div className="mt-3 whitespace-pre-wrap text-sm">{t.body}</div> : null}
        </CardContent>
      </Card>
      <div className="space-y-3">
        {roots.length === 0 ? <EmptyState icon={MessageSquare} title="No replies yet" className="py-8" /> : roots.map((p) => <PostCard key={p.id} p={p} />)}
      </div>
      {!readOnly && !t.locked ? (
        <form action={replyToThread} className="mt-4 space-y-2 rounded-2xl border bg-card p-4">
          <input type="hidden" name="thread_id" value={threadId} />
          <label className="text-sm font-semibold" htmlFor="reply-body">Add a reply</label>
          <Textarea id="reply-body" name="body" required rows={3} maxLength={5000} placeholder="Share your answer or question…" />
          <SubmitButton><Reply /> Post reply</SubmitButton>
        </form>
      ) : t.locked ? <p className="mt-4 text-center text-xs text-muted-foreground">This thread is locked.</p> : null}
    </div>
  );
}
