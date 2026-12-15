import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** Server-safe pagination links driven by `?page=`. */
export function Pagination({ page, size, total, basePath, params = {} }: { page: number; size: number; total: number; basePath: string; params?: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const href = (p: number) => {
    const u = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) u.set(k, v); });
    u.set("page", String(p));
    return `${basePath}?${u.toString()}`;
  };
  if (total === 0) return null;
  return (
    <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        Showing <b>{Math.min(total, (page - 1) * size + 1)}</b>–<b>{Math.min(total, page * size)}</b> of <b>{total}</b>
      </span>
      <div className="flex items-center gap-1">
        <Button asChild variant="outline" size="sm" aria-label="Previous page">
          <Link href={href(Math.max(1, page - 1))} aria-disabled={page <= 1} className={cn(page <= 1 && "pointer-events-none opacity-50")}><ChevronLeft /> Prev</Link>
        </Button>
        <span className="px-2 text-xs">Page {page} / {pages}</span>
        <Button asChild variant="outline" size="sm" aria-label="Next page">
          <Link href={href(Math.min(pages, page + 1))} aria-disabled={page >= pages} className={cn(page >= pages && "pointer-events-none opacity-50")}>Next <ChevronRight /></Link>
        </Button>
      </div>
    </div>
  );
}

/** GET form wrapper for list filters; children are inputs/selects with `name`s. */
export function FilterBar({ action, children, hidden = {} }: { action: string; children: React.ReactNode; hidden?: Record<string, string | undefined> }) {
  return (
    <form action={action} method="get" className="ssu-card mb-4 flex flex-wrap items-end gap-2 p-3">
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      {children}
      <Button type="submit" size="sm" variant="secondary">Apply</Button>
      <Button asChild type="button" size="sm" variant="ghost"><Link href={action}>Reset</Link></Button>
    </form>
  );
}

/** Label + value row, used in detail cards. */
export function KeyVal({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-0.5 py-1.5", className)}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm">{children ?? "—"}</div>
    </div>
  );
}

/** Tiny coloured pill with optional icon (for verified flags etc.). */
export function Pill({ children, tone = "muted", icon: Icon, title }: { children?: React.ReactNode; tone?: "green" | "red" | "gold" | "muted" | "maroon"; icon?: LucideIcon; title?: string }) {
  const cls = {
    green: "bg-green/10 text-green border-green/30",
    red: "bg-destructive/10 text-destructive border-destructive/30",
    gold: "bg-gold/15 text-ink border-gold/40",
    muted: "bg-muted text-muted-foreground border-border",
    maroon: "bg-primary/10 text-primary border-primary/30",
  }[tone];
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", cls)}>
      {Icon ? <Icon className="h-3 w-3" aria-hidden /> : null}
      {children}
    </span>
  );
}

/** Horizontal mini progress bar (e.g. docs verified x/y). */
export function MiniBar({ value, max, tone = "green", label }: { value: number; max: number; tone?: "green" | "gold" | "maroon"; label?: string }) {
  const pctv = max > 0 ? Math.round((value / max) * 100) : 0;
  const bar = { green: "bg-green", gold: "bg-gold", maroon: "bg-primary" }[tone];
  return (
    <div className="flex items-center gap-2" title={label}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", bar)} style={{ width: `${pctv}%` }} /></div>
      <span className="text-xs tabular-nums text-muted-foreground">{value}/{max}</span>
    </div>
  );
}

/** Vertical timeline for status transitions / remarks. */
export function Timeline({ items }: { items: { title: React.ReactNode; meta?: React.ReactNode; body?: React.ReactNode; tone?: "green" | "red" | "gold" | "muted" }[] }) {
  if (!items.length) return null;
  return (
    <ol className="relative ml-2 border-l border-border pl-5">
      {items.map((it, i) => {
        const dot = { green: "bg-green", red: "bg-destructive", gold: "bg-gold", muted: "bg-muted-foreground/50" }[it.tone ?? "muted"];
        return (
          <li key={i} className="mb-4 last:mb-0">
            <span className={cn("absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-card", dot)} />
            <div className="text-sm font-semibold">{it.title}</div>
            {it.meta ? <div className="text-xs text-muted-foreground">{it.meta}</div> : null}
            {it.body ? <div className="mt-1 text-sm">{it.body}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}
