import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { type LucideIcon, ArrowRight, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/** Page header with optional illustration, used on every workspace page. */
export function PageHeader({ title, subtitle, icon: Icon, actions, image, className, crumbs }: { title: string; subtitle?: string; icon?: LucideIcon; actions?: React.ReactNode; image?: string; className?: string; crumbs?: { label: string; href?: string }[] }) {
  return (
    <div className={cn("relative mb-6 overflow-hidden rounded-2xl ssu-gradient text-white", className)}>
      {image ? <Image src={image} alt="" fill sizes="100vw" className="ssu-hero-img decorative" priority={false} /> : <div className="absolute inset-0 ssu-pattern opacity-60" />}
      <div className="relative flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between md:p-7">
        <div className="flex items-center gap-4">
          {Icon ? (
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30 sm:flex">
              <Icon className="h-6 w-6 text-gold-light" />
            </div>
          ) : null}
          <div>
            {crumbs?.length ? (
              <nav className="mb-1 flex flex-wrap gap-1 text-xs text-white/70">
                {crumbs.map((c, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {c.href ? <Link href={c.href} className="hover:text-white">{c.label}</Link> : <span>{c.label}</span>}
                    {i < crumbs.length - 1 ? <span>/</span> : null}
                  </span>
                ))}
              </nav>
            ) : null}
            <h1 className="font-display text-2xl font-semibold leading-tight md:text-3xl">{title}</h1>
            {subtitle ? <p className="mt-1 max-w-2xl text-sm text-white/80">{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <div className="ssu-gold-line" />
    </div>
  );
}

/** KPI tile: big number, label, icon, optional trend/footnote. */
export function StatCard({ label, value, icon: Icon, hint, tone = "maroon", href, className }: { label: string; value: React.ReactNode; icon?: LucideIcon; hint?: string; tone?: "maroon" | "gold" | "green" | "muted"; href?: string; className?: string }) {
  const tones = { maroon: "bg-primary/10 text-primary", gold: "bg-gold/20 text-ink", green: "bg-green/10 text-green", muted: "bg-muted text-muted-foreground" }[tone];
  const body = (
    <div className={cn("ssu-card flex items-center gap-4 p-4 transition-shadow hover:shadow-md", className)}>
      {Icon ? (
        <div className={cn("hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl sm:flex", tones)}>
          <Icon className="h-6 w-6" />
        </div>
      ) : null}
      <div className="min-w-0">
        <div className="text-2xl font-bold leading-none tracking-tight">{value}</div>
        <div className="mt-1 truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
        {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** Big tappable tile with icon + title — used for "less text, more visuals" navigation grids. */
export function ActionTile({ title, description, icon: Icon, href, image, badge, className, tone = "maroon" }: { title: string; description?: string; icon?: LucideIcon; href: string; image?: string; badge?: React.ReactNode; className?: string; tone?: "maroon" | "gold" | "green" }) {
  const tones = { maroon: "from-maroon-dark to-maroon", gold: "from-gold to-gold-light", green: "from-green to-[#2d7a60]" }[tone];
  return (
    <Link href={href} className={cn("group relative block overflow-hidden rounded-2xl border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <div className={cn("relative h-28 w-full bg-gradient-to-br", tones)}>
        {image ? <Image src={image} alt="" fill sizes="(max-width:768px) 100vw, 33vw" className="object-cover opacity-60 transition-transform group-hover:scale-105 decorative" /> : null}
        {Icon ? (
          <div className="absolute bottom-3 left-4 flex h-12 w-12 items-center justify-center rounded-xl bg-white/90 text-maroon shadow">
            <Icon className="h-6 w-6" />
          </div>
        ) : null}
        {badge ? <div className="absolute right-3 top-3">{badge}</div> : null}
      </div>
      <div className="flex items-center justify-between gap-2 p-4">
        <div className="min-w-0">
          <div className="truncate font-semibold">{title}</div>
          {description ? <div className="truncate text-xs text-muted-foreground">{description}</div> : null}
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>
    </Link>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }: { icon?: LucideIcon; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center", className)}>
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-sand text-maroon">
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="font-semibold">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Section({ title, description, actions, children, className }: { title?: string; description?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("mb-6", className)}>
      {title ? (
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">{title}</h2>
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-muted", className)} />;
}

export function Table({ className, ...props }: React.HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border bg-card">
      <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  );
}
export const THead = ({ className, ...p }: React.HTMLAttributes<HTMLTableSectionElement>) => <thead className={cn("bg-muted/60 [&_tr]:border-b", className)} {...p} />;
export const TBody = ({ className, ...p }: React.HTMLAttributes<HTMLTableSectionElement>) => <tbody className={cn("[&_tr:last-child]:border-0", className)} {...p} />;
export const TR = ({ className, ...p }: React.HTMLAttributes<HTMLTableRowElement>) => <tr className={cn("border-b transition-colors hover:bg-muted/40", className)} {...p} />;
export const TH = ({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) => <th className={cn("h-10 px-3 text-left align-middle text-xs font-semibold uppercase tracking-wide text-muted-foreground", className)} {...p} />;
export const TD = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) => <td className={cn("px-3 py-2.5 align-middle", className)} {...p} />;

export function LinkButton({ href, children, variant = "default", size = "default", className }: { href: string; children: React.ReactNode; variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"]; className?: string }) {
  return (
    <Button asChild variant={variant} size={size} className={className}>
      <Link href={href}>{children}</Link>
    </Button>
  );
}

/** Simple step indicator (used in application wizard, exam pre-checks, study-flow). */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex w-full items-center gap-2 overflow-x-auto">
      {steps.map((s, i) => {
        const done = i < current, active = i === current;
        return (
          <li key={s} className="flex shrink-0 items-center gap-2">
            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold", done ? "bg-green text-white" : active ? "bg-primary text-white ring-4 ring-primary/20" : "bg-muted text-muted-foreground")}>{done ? "✓" : i + 1}</span>
            <span className={cn("text-xs font-medium", active ? "text-primary" : "text-muted-foreground")}>{s}</span>
            {i < steps.length - 1 ? <span className="h-px w-6 bg-border" /> : null}
          </li>
        );
      })}
    </ol>
  );
}
