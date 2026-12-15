"use client";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, Legend } from "recharts";
import { ChartFrame, chartTheme } from "@/components/charts/chart-frame";
import { fmtDate } from "@/lib/utils";

const MAROON = "#9a3b2e";
const GOLD = "#d99a3e";
const GREEN = "#2d7a60";

export function DistributionChart({ data, color = MAROON, label = "Students", title = "Score distribution" }: { data: { bucket: string; count: number }[]; color?: string; label?: string; title?: string }) {
  if (!data.some((d) => d.count > 0)) return <p className="py-10 text-center text-sm text-muted-foreground">No data yet</p>;
  const top = data.reduce((a, b) => (b.count > a.count ? b : a));
  return (
    <ChartFrame title={title} summary={`${data.reduce((s, d) => s + d.count, 0)} ${label.toLowerCase()}; most in ${top.bucket} (${top.count}).`} columns={[{ key: "bucket", label: "Range" }, { key: "count", label }]} rows={data}>
      <div className="h-56 w-full">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className={chartTheme.gridClass} vertical={false} />
            <XAxis dataKey="bucket" tick={chartTheme.tick} />
            <YAxis allowDecimals={false} tick={chartTheme.tick} />
            <Tooltip cursor={chartTheme.cursor} {...chartTheme.tooltip} />
            <Bar dataKey="count" name={label} fill={color} radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

export function ConsumptionChart({ data }: { data: { chapter: string; views: number; completions: number; watchMinutes: number }[] }) {
  if (!data.some((d) => d.views > 0)) return <p className="py-10 text-center text-sm text-muted-foreground">No content views yet</p>;
  const rows = data.map((d, i) => ({ ...d, short: `Ch ${i + 1}` }));
  const weakest = rows.filter((r) => r.views > 0).reduce((a, b) => (b.completions / b.views < a.completions / a.views ? b : a));
  return (
    <ChartFrame title="Content views and completions by chapter" summary={`${rows.length} chapters; lowest completion rate: ${weakest.chapter} (${weakest.completions} of ${weakest.views} views).`}
      columns={[{ key: "chapter", label: "Chapter" }, { key: "views", label: "Views" }, { key: "completions", label: "Completions" }, { key: "watchMinutes", label: "Watch minutes" }]} rows={rows}>
      <div className="h-64 w-full">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className={chartTheme.gridClass} vertical={false} />
            <XAxis dataKey="short" tick={chartTheme.tick} />
            <YAxis allowDecimals={false} tick={chartTheme.tick} />
            <Tooltip labelFormatter={(_, p) => (p?.[0]?.payload as { chapter?: string } | undefined)?.chapter ?? ""} {...chartTheme.tooltip} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="views" name="Views" fill={GOLD} radius={[4, 4, 0, 0]} />
            <Bar dataKey="completions" name="Completions" fill={GREEN} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

export function AttendanceChart({ data }: { data: { date: string; pct: number }[] }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-muted-foreground">No completed sessions yet</p>;
  const rows = data.map((d) => ({ day: fmtDate(d.date, "d MMM"), pct: Math.round(d.pct) }));
  const avg = Math.round(rows.reduce((s, r) => s + r.pct, 0) / rows.length);
  const low = rows.reduce((a, b) => (b.pct < a.pct ? b : a));
  return (
    <ChartFrame title="Attendance by class" summary={`${rows.length} classes; average ${avg}%; lowest ${low.pct}% on ${low.day}.`} columns={[{ key: "day", label: "Class" }, { key: "pct", label: "Attendance", format: "percent" }]} rows={rows}>
      <div className="h-56 w-full">
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className={chartTheme.gridClass} vertical={false} />
            <XAxis dataKey="day" tick={chartTheme.tick} />
            <YAxis domain={[0, 100]} tick={chartTheme.tick} unit="%" />
            <Tooltip formatter={(v) => [`${v}%`, "Attendance"]} {...chartTheme.tooltip} />
            <Line type="monotone" dataKey="pct" stroke={MAROON} strokeWidth={2.5} dot={{ r: 3, fill: GOLD }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}
