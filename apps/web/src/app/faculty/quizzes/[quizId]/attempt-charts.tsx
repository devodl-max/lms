"use client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import { ChartFrame, chartTheme } from "@/components/charts/chart-frame";

const MAROON = "#9a3b2e", GOLD = "#d99a3e", GREEN = "#2d7a60";

export function AttemptCharts({ buckets, perQuestion }: { buckets: { bucket: string; count: number }[]; perQuestion: { name: string; correct: number }[] }) {
  const hardest = perQuestion.slice(0, 12);
  const total = buckets.reduce((s, b) => s + b.count, 0);
  const mode = buckets.length ? buckets.reduce((a, b) => (b.count > a.count ? b : a)) : null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="ssu-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Score distribution</h3>
        <ChartFrame title="Score distribution" summary={`${total} attempts${mode ? `; most scored ${mode.bucket} (${mode.count})` : ""}.`} columns={[{ key: "bucket", label: "Score range" }, { key: "count", label: "Attempts" }]} rows={buckets}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buckets} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} className={chartTheme.gridClass} />
                <XAxis dataKey="bucket" tick={chartTheme.tick} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={chartTheme.tick} axisLine={false} tickLine={false} />
                <Tooltip cursor={chartTheme.cursor} {...chartTheme.tooltip} />
                <Bar dataKey="count" name="Attempts" fill={MAROON} radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>
      </div>
      <div className="ssu-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Correct rate per question (hardest first)</h3>
        <ChartFrame title="Correct rate per question" summary={hardest.length ? `Hardest: ${hardest[0].name} at ${hardest[0].correct}% correct; ${hardest.filter((q) => q.correct < 40).length} question(s) below 40%.` : "No answers yet."} columns={[{ key: "name", label: "Question" }, { key: "correct", label: "Correct", format: "percent" }]} rows={hardest}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hardest} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} className={chartTheme.gridClass} />
                <XAxis type="number" domain={[0, 100]} tick={chartTheme.tick} axisLine={false} tickLine={false} unit="%" />
                <YAxis type="category" dataKey="name" width={140} tick={{ ...chartTheme.tick, fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v: number) => [`${v}%`, "Correct"]} {...chartTheme.tooltip} />
                <Bar dataKey="correct" radius={[0, 4, 4, 0]} maxBarSize={18}>
                  {hardest.map((q, i) => <Cell key={i} fill={q.correct < 40 ? MAROON : q.correct > 80 ? GREEN : GOLD} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>
      </div>
    </div>
  );
}
