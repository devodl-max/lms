import * as React from "react";
import { cn } from "@/lib/utils";

export type ChartRow = Record<string, string | number | null | undefined>;

/**
 * Accessible wrapper for every chart: a <figure> with a caption and one-line summary, the visual chart hidden from
 * screen readers, and the same numbers as a table — announced to assistive tech and one tap away for everyone
 * ("Show data"), which also helps on low-bandwidth mode or tiny screens.
 */
export function ChartFrame({ title, summary, columns, rows, children, className }: {
  title: string;
  summary: string;
  columns: { key: string; label: string; format?: "inr" | "percent" | "number" }[];
  rows: ChartRow[];
  children: React.ReactNode;
  className?: string;
}) {
  const fmt = (v: ChartRow[string], f?: string) => {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v !== "number") return String(v);
    if (f === "inr") return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v);
    if (f === "percent") return `${Math.round(v)}%`;
    return new Intl.NumberFormat("en-IN").format(v);
  };
  return (
    <figure className={cn("m-0", className)} data-testid="chart">
      <figcaption className="sr-only">{title}. {summary}</figcaption>
      <div aria-hidden="true">{children}</div>
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show data</summary>
        <div className="mt-2 max-h-60 overflow-auto rounded-lg border" tabIndex={0} role="region" aria-label={`${title} data`}>
          <table className="w-full text-left">
            <caption className="sr-only">{title}</caption>
            <thead className="bg-muted/60"><tr>{columns.map((c) => <th key={c.key} scope="col" className="px-2 py-1 font-semibold">{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className="border-t">{columns.map((c) => <td key={c.key} className="px-2 py-1 tabular-nums">{fmt(r[c.key], c.format)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Recharts styling that follows the theme (light/dark) through CSS classes instead of fixed hex values. */
export const chartTheme = {
  tick: { fontSize: 11, className: "fill-muted-foreground" },
  gridClass: "[&_line]:stroke-border",
  tooltip: { contentStyle: { borderRadius: 10, fontSize: 12, background: "var(--card)", border: "1px solid var(--border)", color: "var(--foreground)" }, labelStyle: { color: "var(--foreground)" } },
  cursor: { fill: "rgba(217,154,62,0.14)" },
} as const;
