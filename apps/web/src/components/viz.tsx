import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Small server-rendered charts (plain SVG / CSS, no JavaScript): quick on weak connections, themed for light and
 * dark through --viz-* tokens (validated for colour-blind separation). Every chart prints its values as text, so
 * nothing is readable by colour alone.
 */
export const VIZ = ["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)"] as const;
export type Tone = 1 | 2 | 3 | 4;
const col = (t: Tone) => VIZ[t - 1];
const clamp = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));

/** Progress ring with the value in the middle. */
export function Ring({ value, size = 92, stroke = 9, tone = 1, label, sub, className }: { value: number; size?: number; stroke?: number; tone?: Tone; label?: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  const v = clamp(value), r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v)}%`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        {v > 0 ? <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col(tone)} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} /> : null}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight" aria-hidden>
        <span className="text-lg font-bold tabular-nums">{label ?? `${Math.round(v)}%`}</span>
        {sub ? <span className="text-[10px] text-muted-foreground">{sub}</span> : null}
      </span>
    </span>
  );
}

/** Tile: icon, big value, short label. The visual alternative to a sentence. */
export function Tile({ icon: Icon, value, label, tone = 1, href, hint, className, testId }: { icon: LucideIcon; value: React.ReactNode; label: string; tone?: Tone; href?: string; hint?: string; className?: string; testId?: string }) {
  const body = (
    <div data-testid={testId} className={cn("ssu-card flex h-full items-center gap-3 p-3.5 transition-all", href && "hover:-translate-y-0.5 hover:shadow-md", className)}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: col(tone) }}><Icon className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0"><span className="block text-xl font-bold leading-none tabular-nums">{value}</span><span className="mt-1 block text-xs text-muted-foreground">{label}</span>{hint ? <span className="block text-[11px] text-muted-foreground">{hint}</span> : null}</span>
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

/** Horizontal bars, one per row, with the value printed at the end. */
export function BarList({ rows, max, unit = "", tone = 1, empty = "Nothing to show yet." }: { rows: { label: string; value: number; href?: string; note?: string; tone?: Tone }[]; max?: number; unit?: string; tone?: Tone; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const top = Math.max(1, max ?? Math.max(...rows.map((r) => r.value)));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const inner = (
          <>
            <span className="mb-1 flex items-baseline justify-between gap-2 text-sm"><span className="truncate font-medium">{r.label}</span><span className="shrink-0 font-semibold tabular-nums">{r.value}{unit}{r.note ? <span className="ml-1 text-xs font-normal text-muted-foreground">{r.note}</span> : null}</span></span>
            <span className="block h-2.5 overflow-hidden rounded-r bg-muted"><span className="block h-full rounded-r" style={{ width: `${clamp((r.value / top) * 100)}%`, background: col(r.tone ?? tone) }} /></span>
          </>
        );
        return <li key={r.label} title={`${r.label}: ${r.value}${unit}`}>{r.href ? <Link href={r.href} className="block rounded-lg hover:bg-muted/50">{inner}</Link> : inner}</li>;
      })}
    </ul>
  );
}

/** Vertical columns for a short series (weekly activity, marks distribution). */
export function Columns({ data, height = 120, tone = 1, unit = "" }: { data: { label: string; value: number }[]; height?: number; tone?: Tone; unit?: string }) {
  const top = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2" style={{ height: height + 38 }} role="img" aria-label={data.map((d) => `${d.label}: ${d.value}${unit}`).join(", ")}>
      {data.map((d, i) => (
        <div key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end" title={`${d.label}: ${d.value}${unit}`}>
          <span className="text-[11px] font-semibold tabular-nums">{d.value || ""}</span>
          <span className="w-full max-w-9 rounded-t" style={{ height: Math.max(d.value ? 4 : 2, (d.value / top) * height), background: d.value ? col(tone) : "var(--muted)" }} />
          <span className="mt-1 w-full truncate text-center text-[10px] text-muted-foreground">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

/** One stacked bar with a legend that carries the numbers. */
export function StackBar({ parts, label }: { parts: { label: string; value: number; tone: Tone }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
      <div className="flex h-4 gap-0.5 overflow-hidden rounded">
        {total ? parts.filter((p) => p.value).map((p) => <span key={p.label} title={`${p.label}: ${p.value}`} style={{ width: `${(p.value / total) * 100}%`, background: col(p.tone) }} />) : <span className="w-full bg-muted" />}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {parts.map((p) => <span key={p.label} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: col(p.tone) }} /> {p.label} <b className="tabular-nums">{p.value}</b></span>)}
      </div>
    </div>
  );
}

/** Weekday × part-of-day heat map: darker means more study activity. */
export function StudyHeatmap({ grid }: { grid: number[][] }) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], parts = ["Night", "Morning", "Afternoon", "Evening"];
  const top = Math.max(1, ...grid.flat());
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[260px] border-separate border-spacing-1 text-[11px]">
        <caption className="sr-only">Study activity by weekday and time of day</caption>
        <thead><tr><th />{parts.map((p) => <th key={p} scope="col" className="font-medium text-muted-foreground">{p}</th>)}</tr></thead>
        <tbody>{days.map((d, i) => (
          <tr key={d}><th scope="row" className="w-9 text-left font-medium text-muted-foreground">{d}</th>
            {parts.map((p, j) => { const v = grid[i]?.[j] ?? 0; return <td key={p} title={`${d} ${p}: ${v}`} className="h-6 rounded text-center tabular-nums" style={{ background: v ? `color-mix(in srgb, var(--viz-2) ${18 + Math.round((v / top) * 62)}%, var(--card))` : "var(--muted)", color: v / top > 0.6 ? "#fff" : "var(--foreground)" }}>{v || ""}</td>; })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Level, XP and progress to the next level. */
export function XpBar({ level, title, xp, next, from }: { level: number; title: string; xp: number; next: number; from: number }) {
  const pct = clamp(((xp - from) / Math.max(1, next - from)) * 100);
  return (
    <div data-testid="xp-bar" className="flex items-center gap-3">
      <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-gold text-ink shadow"><span className="text-[10px] font-semibold uppercase">Level</span><span className="text-xl font-bold leading-none">{level}</span></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2"><span className="truncate font-display text-lg font-semibold">{title}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{xp} XP</span></div>
        <div className="mt-1 h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><div className="h-full rounded-full bg-gold" style={{ width: `${pct}%` }} /></div>
        <div className="mt-1 text-xs text-muted-foreground">{Math.max(0, next - xp)} XP to level {level + 1}</div>
      </div>
    </div>
  );
}
