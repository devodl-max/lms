"use client";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { ChartFrame, chartTheme } from "@/components/charts/chart-frame";

/** Small bar chart used on the admin dashboard (students per programme etc.), with a data table for everyone. */
export function MiniBarChart({ data, color = "#9a3b2e", height = 180, title = "Learners per programme", valueLabel = "Learners" }: { data: { name: string; value: number }[]; color?: string; height?: number; title?: string; valueLabel?: string }) {
  if (!data.length) return <div className="flex h-[180px] items-center justify-center text-sm text-muted-foreground">No data yet</div>;
  const top = data.reduce((a, b) => (b.value > a.value ? b : a));
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <ChartFrame title={title} summary={`${total} ${valueLabel.toLowerCase()} across ${data.length}; largest: ${top.name} with ${top.value}.`} columns={[{ key: "name", label: "Item" }, { key: "value", label: valueLabel }]} rows={data}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} className={chartTheme.gridClass} />
          <XAxis dataKey="name" tick={chartTheme.tick} axisLine={false} tickLine={false} />
          <YAxis tick={chartTheme.tick} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip cursor={chartTheme.cursor} {...chartTheme.tooltip} />
          <Bar dataKey="value" name={valueLabel} radius={[6, 6, 0, 0]}>
            {data.map((_, i) => <Cell key={i} fill={i % 2 === 0 ? color : "#d99a3e"} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
