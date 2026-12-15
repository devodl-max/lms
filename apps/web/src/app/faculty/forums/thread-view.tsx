"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pin, PinOff, Lock, Unlock, Trash2, Reply, Star, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/blocks";
import { cn, fromNow } from "@/lib/utils";
import { setThreadFlags, replyToThread, pinReply, deletePost, deleteThread } from "./actions";

export type ThreadData = { id: string; title: string; body: string | null; pinned: boolean; locked: boolean; likes: number; created_at: string; author: string; authorIsStaff: boolean; subject: string; posts: { id: string; body: string; likes: number; faculty_pinned: boolean; parent_id: string | null; created_at: string; author: string; mine: boolean; staff: boolean }[] };

export function ThreadView({ data }: { data: ThreadData }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [reply, setReply] = React.useState(""); const [pinned, setPinned] = React.useState(false); const [parent, setParent] = React.useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: true; data?: unknown } | { ok: false; error: string }>, msg: string, after?: () => void) => start(async () => { const r = await fn(); if (r.ok) { toast.success(msg); after?.(); } else toast.error(r.error); });
  return (
    <div className="space-y-4">
      <article className="ssu-card p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{data.author}</span>{data.authorIsStaff ? <Badge variant="gold">Staff</Badge> : null}<span>{fromNow(data.created_at)}</span><span className="inline-flex items-center gap-1"><ThumbsUp className="h-3 w-3" /> {data.likes}</span>
          {data.pinned ? <Badge variant="gold"><Pin className="h-3 w-3" /> Pinned</Badge> : null}{data.locked ? <Badge variant="muted"><Lock className="h-3 w-3" /> Locked</Badge> : null}
        </div>
        <div className="whitespace-pre-wrap text-sm">{data.body || <span className="text-muted-foreground">No body</span>}</div>
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => setThreadFlags({ id: data.id, pinned: !data.pinned }), data.pinned ? "Unpinned" : "Pinned")}>{data.pinned ? <><PinOff /> Unpin</> : <><Pin /> Pin</>}</Button>
          <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => setThreadFlags({ id: data.id, locked: !data.locked }), data.locked ? "Unlocked" : "Locked")}>{data.locked ? <><Unlock /> Unlock</> : <><Lock /> Lock</>}</Button>
          <Button size="sm" variant="ghost" className="ml-auto text-destructive" onClick={() => { const reason = prompt("Reason for deleting this thread?") ?? ""; if (reason !== null && confirm("Delete the whole thread?")) run(() => deleteThread({ id: data.id, reason }), "Thread deleted", () => router.push("/faculty/forums")); }}><Trash2 /> Delete thread</Button>
        </div>
      </article>

      <section className="space-y-2">
        <h3 className="font-display text-lg font-semibold">Replies ({data.posts.length})</h3>
        {data.posts.length === 0 ? <EmptyState icon={Reply} title="No replies yet" className="py-8" /> : data.posts.map((p) => (
          <div key={p.id} className={cn("ssu-card p-4", p.faculty_pinned && "border-gold bg-gold/5", p.parent_id && "ml-6")}>
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{p.author}</span>{p.staff ? <Badge variant="gold">Staff</Badge> : null}<span>{fromNow(p.created_at)}</span><span className="inline-flex items-center gap-1"><ThumbsUp className="h-3 w-3" /> {p.likes}</span>
              {p.faculty_pinned ? <Badge variant="gold"><Star className="h-3 w-3" /> Faculty answer</Badge> : null}
              <span className="ml-auto flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label="Reply" onClick={() => { setParent(p.id); document.getElementById("reply-box")?.focus(); }}><Reply /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={p.faculty_pinned ? "Unmark answer" : "Mark as faculty answer"} loading={pending} onClick={() => run(() => pinReply({ id: p.id, thread_id: data.id, faculty_pinned: !p.faculty_pinned }), p.faculty_pinned ? "Unmarked" : "Marked as faculty answer")}><Star className={p.faculty_pinned ? "fill-gold text-gold" : ""} /></Button>
                <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label="Delete post" onClick={() => { if (confirm("Delete this post?")) run(() => deletePost({ id: p.id, thread_id: data.id, reason: "moderation" }), "Post deleted"); }}><Trash2 /></Button>
              </span>
            </div>
            <div className="whitespace-pre-wrap text-sm">{p.body}</div>
          </div>
        ))}
      </section>

      <form className="ssu-card space-y-2 p-4" onSubmit={(e) => { e.preventDefault(); run(() => replyToThread({ thread_id: data.id, body: reply, parent_id: parent, faculty_pinned: pinned }), "Reply posted", () => { setReply(""); setParent(null); setPinned(false); }); }}>
        <div className="flex items-center justify-between text-sm font-semibold"><span>Reply as faculty</span>{parent ? <button type="button" className="text-xs text-primary underline" onClick={() => setParent(null)}>replying to a post · clear</button> : null}</div>
        <Textarea id="reply-box" rows={4} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={data.locked ? "Thread is locked; faculty can still reply." : "Write your reply…"} />
        <div className="flex items-center gap-3"><label className="flex items-center gap-2 text-sm"><Checkbox checked={pinned} onCheckedChange={(v) => setPinned(!!v)} /> Mark as faculty answer</label><Button type="submit" className="ml-auto" loading={pending} disabled={reply.trim().length === 0}><Reply /> Post reply</Button></div>
      </form>
    </div>
  );
}
