import { cn } from "@/lib/utils";

/** Dropout-risk pill (low / medium / high + score 0-100). */
export function RiskPill({ level, score }: { level: string; score: number }) {
  const cls = level === "high" ? "bg-destructive/10 text-destructive border-destructive/30" : level === "medium" ? "bg-gold/20 text-ink border-gold/40" : "bg-green/10 text-green border-green/30";
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold", cls)}><span className="h-1.5 w-1.5 rounded-full bg-current" />{level} · {score}</span>;
}
