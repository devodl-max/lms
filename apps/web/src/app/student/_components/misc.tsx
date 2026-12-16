import Link from "next/link";
import { Lock, Video, BookOpen, ListChecks, MessageSquare, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Banner for GRADUATED / ALUMNI / SUSPENDED students: everything is read-only. */
export function ReadOnlyBanner({ status }: { status?: string | null }) {
  const alumni = status === "GRADUATED" || status === "ALUMNI";
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm">
      <Lock className="h-5 w-5 shrink-0 text-primary" />
      <div>
        <span className="font-semibold">{alumni ? "Alumni access" : "Read-only access"}</span> — you can view content and download your documents, but submissions and new posts are disabled.
        {alumni ? <> See <Link href="/student/certificates" className="underline">certificates</Link>.</> : null}
      </div>
    </div>
  );
}

/* ---------------- Four-quadrant styling (UGC: video / reading / self-assessment / discussion) ---------------- */
export type QuadrantKey = "video" | "reading" | "assessment" | "discussion";
export const QUADRANTS: Record<QuadrantKey, { title: string; icon: LucideIcon; color: string; bg: string; border: string; text: string }> = {
  video: { title: "Video lectures", icon: Video, color: "bg-primary", bg: "bg-primary/5", border: "border-primary/30", text: "text-primary" },
  reading: { title: "Electronic Learning Material (ELM)", icon: BookOpen, color: "bg-gold", bg: "bg-gold/10", border: "border-gold/40", text: "text-ink" },
  assessment: { title: "Self-assessment", icon: ListChecks, color: "bg-green", bg: "bg-green/5", border: "border-green/30", text: "text-green" },
  discussion: { title: "Discussion", icon: MessageSquare, color: "bg-maroon-light", bg: "bg-sand", border: "border-maroon-light/30", text: "text-maroon-dark" },
};

export function QuadrantCard({ k, children, count, className, actions }: { k: QuadrantKey; children: React.ReactNode; count?: number; className?: string; actions?: React.ReactNode }) {
  const q = QUADRANTS[k];
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm", q.border, className)} aria-label={q.title}>
      <header className={cn("flex items-center gap-3 border-b px-4 py-3", q.bg, q.border)}>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl text-white", q.color)}><q.icon className="h-5 w-5" /></span>
        <h2 className={cn("font-display text-base font-semibold", q.text)}>{q.title}</h2>
        {typeof count === "number" ? <span className="ml-auto rounded-full bg-card px-2 py-0.5 text-xs font-bold shadow-sm">{count}</span> : null}
        {actions}
      </header>
      <div className="flex-1 p-3">{children}</div>
    </section>
  );
}

/** Small coloured pill with an icon — used instead of sentences. */
export function Pill({ children, tone = "muted", className }: { children: React.ReactNode; tone?: "muted" | "green" | "gold" | "red" | "maroon"; className?: string }) {
  const t = { muted: "bg-muted text-muted-foreground", green: "bg-green/10 text-green", gold: "bg-gold/20 text-ink", red: "bg-destructive/10 text-destructive", maroon: "bg-primary/10 text-primary" }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", t, className)}>{children}</span>;
}
