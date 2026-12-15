"use client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import { ChartFrame, chartTheme } from "@/components/charts/chart-frame";

const MAROON = "#9a3b2e";
const GOLD = "#d99a3e";
const GREEN = "#2d7a60";

export type BarDatum = { label: string; value: number; tone?: "maroon" | "gold" | "green" | "red" };
const toneColor = { maroon: MAROON, gold: GOLD, green: GREEN, red: "#b3261e" };
type Format = "inr" | "percent";

const fmtOf = (format?: Format) => (v: number) =>
  format === "inr" ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v) : format === "percent" ? `${Math.round(v)}%` : new Intl.NumberFormat("en-IN").format(v);

/** One-line spoken summary: count, total and the largest bar. */
export function barSummary(data: BarDatum[], valueLabel: string, format?: Format) {
  if (!data.length) return "No data yet.";
  const f = fmtOf(format);
  const top = data.reduce((a, b) => (b.value > a.value ? b : a));
  const total = data.reduce((s, d) => s + d.value, 0);
  return `${data.length} ${data.length === 1 ? "bar" : "bars"}; ${format === "percent" ? "" : `total ${valueLabel.toLowerCase()} ${f(total)}; `}highest: ${top.label} at ${f(top.value)}.`;
}

/** Single-series vertical bar chart: thin rounded marks, recessive grid, hover tooltip, data table for everyone. */
export function SimpleBars({ data, height = 220, valueLabel = "Value", format, title }: { data: BarDatum[]; height?: number; valueLabel?: string; format?: Format; title?: string }) {
  const fmt = fmtOf(format);
  if (!data.length) return <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">No data yet</div>;
  return (
    <ChartFrame title={title ?? valueLabel} summary={barSummary(data, valueLabel, format)} columns={[{ key: "label", label: "Item" }, { key: "value", label: valueLabel, format: format ?? "number" }]} rows={data}>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} className={chartTheme.gridClass} />
            <XAxis dataKey="label" tick={chartTheme.tick} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={chartTheme.tick} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip cursor={chartTheme.cursor} formatter={(v: number) => [fmt(v), valueLabel]} {...chartTheme.tooltip} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={38}>
              {data.map((d, i) => <Cell key={i} fill={toneColor[d.tone ?? "maroon"]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/** Horizontal bars for ranking-type data (top IPs, mentor load). */
export function HBars({ data, height = 220, valueLabel = "Value", title }: { data: BarDatum[]; height?: number; valueLabel?: string; title?: string }) {
  if (!data.length) return <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">No data yet</div>;
  return (
    <ChartFrame title={title ?? valueLabel} summary={barSummary(data, valueLabel)} columns={[{ key: "label", label: "Item" }, { key: "value", label: valueLabel }]} rows={data}>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }} barCategoryGap="25%">
            <CartesianGrid horizontal={false} className={chartTheme.gridClass} />
            <XAxis type="number" tick={chartTheme.tick} axisLine={false} tickLine={false} allowDecimals={false} />
            <YAxis type="category" dataKey="label" width={110} tick={chartTheme.tick} axisLine={false} tickLine={false} />
            <Tooltip cursor={chartTheme.cursor} formatter={(v: number) => [v, valueLabel]} {...chartTheme.tooltip} />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={18}>
              {data.map((d, i) => <Cell key={i} fill={toneColor[d.tone ?? "maroon"]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}
