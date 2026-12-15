"use client";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from "recharts";
import { ChartFrame, chartTheme } from "@/components/charts/chart-frame";

/** SGPA per published semester with the CGPA as a reference line. */
export function SgpaChart({ points, cgpa }: { points: { sem: string; sgpa: number; credits: number }[]; cgpa: number | null }) {
  if (!points.length) return null;
  const best = points.reduce((a, b) => (b.sgpa > a.sgpa ? b : a));
  const trend = points.length > 1 ? (points[points.length - 1].sgpa >= points[points.length - 2].sgpa ? "up" : "down") : null;
  return (
    <ChartFrame title="SGPA by semester" summary={`${points.length} published semester${points.length === 1 ? "" : "s"}; best ${best.sgpa} in ${best.sem}${cgpa ? `; CGPA ${cgpa}` : ""}${trend ? `; latest semester is ${trend}` : ""}.`}
      columns={[{ key: "sem", label: "Semester" }, { key: "sgpa", label: "SGPA" }, { key: "credits", label: "Credits earned" }]} rows={points}>
      <div className="h-48 w-full">
        <ResponsiveContainer>
          <LineChart data={points} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} className={chartTheme.gridClass} />
            <XAxis dataKey="sem" tick={chartTheme.tick} />
            <YAxis domain={[0, 10]} tick={chartTheme.tick} />
            <Tooltip formatter={(v: number) => [v, "SGPA"]} {...chartTheme.tooltip} />
            {cgpa ? <ReferenceLine y={cgpa} stroke="#d99a3e" strokeDasharray="4 4" label={{ value: `CGPA ${cgpa}`, position: "insideTopRight", fontSize: 11, className: "fill-muted-foreground" }} /> : null}
            <Line type="monotone" dataKey="sgpa" stroke="#9a3b2e" strokeWidth={2.5} dot={{ r: 4, fill: "#d99a3e" }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}
