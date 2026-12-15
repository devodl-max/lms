"use client";
import * as React from "react";
import { ThumbsUp, ThumbsDown, Star, MessageSquarePlus, Download } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { saveFeedback, logDownload } from "@/app/student/subjects/actions";

/** Like / dislike / 5-star rating / comment on a content item (content_feedback upsert). */
export function FeedbackWidget({ contentItemId, initial, readOnly, compact }: { contentItemId: string; initial?: { reaction?: string | null; rating?: number | null; comment?: string | null } | null; readOnly?: boolean; compact?: boolean }) {
  const [reaction, setReaction] = React.useState<string | null>(initial?.reaction ?? null);
  const [rating, setRating] = React.useState<number | null>(initial?.rating ?? null);
  const [comment, setComment] = React.useState(initial?.comment ?? "");
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function react(r: "like" | "dislike") {
    if (readOnly) return;
    const next = reaction === r ? null : r;
    setReaction(next);
    await saveFeedback(contentItemId, { reaction: next });
  }
  async function rate(n: number) {
    if (readOnly) return;
    setRating(n);
    await saveFeedback(contentItemId, { rating: n });
    toast.success("Thanks for rating!");
  }
  async function sendComment() {
    setBusy(true);
    const r = await saveFeedback(contentItemId, { comment });
    setBusy(false);
    if (r.ok) {
      toast.success("Comment saved");
      setOpen(false);
    } else toast.error("Could not save comment");
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", compact ? "text-xs" : "text-sm")}>
      <Button type="button" size="sm" variant={reaction === "like" ? "success" : "outline"} onClick={() => react("like")} aria-label="Like" aria-pressed={reaction === "like"} disabled={readOnly}><ThumbsUp /> Like</Button>
      <Button type="button" size="sm" variant={reaction === "dislike" ? "destructive" : "outline"} onClick={() => react("dislike")} aria-label="Dislike" aria-pressed={reaction === "dislike"} disabled={readOnly}><ThumbsDown /></Button>
      <div className="flex items-center gap-0.5" role="radiogroup" aria-label="Rate this content">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star`} disabled={readOnly} onClick={() => rate(n)} className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Star className={cn("h-5 w-5", rating && n <= rating ? "fill-gold text-gold" : "text-muted-foreground/50")} />
          </button>
        ))}
      </div>
      {!readOnly ? (
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}><MessageSquarePlus /> {comment ? "Edit comment" : "Comment"}</Button>
      ) : null}
      {open ? (
        <div className="basis-full space-y-2">
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What did you think of this content? (visible to faculty)" maxLength={1000} aria-label="Comment" />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" size="sm" onClick={sendComment} loading={busy}>Save comment</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Download link that logs `content.download` before opening the file. */
export function DownloadButton({ contentItemId, href, label = "Download" }: { contentItemId: string; href: string; label?: string }) {
  return (
    <Button asChild size="sm" variant="gold">
      <a href={href} target="_blank" rel="noopener noreferrer" download onClick={() => void logDownload(contentItemId)}>
        <Download /> {label}
      </a>
    </Button>
  );
}
