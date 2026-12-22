import { BookText, PlayCircle, MessagesSquare, ListChecks, Check, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { QUADRANTS, type ModuleCounts, type QuadrantKey } from "@/lib/coverage/rules";

const ICON: Record<QuadrantKey, LucideIcon> = { elm: BookText, video: PlayCircle, discussion: MessagesSquare, assessment: ListChecks };
const TONE: Record<QuadrantKey, string> = { elm: "var(--viz-2)", video: "var(--viz-1)", discussion: "var(--viz-3)", assessment: "var(--viz-4)" };

/** Four squares for a module: filled with a count when present, crossed when missing. Labelled for screen readers. */
export function Quadrants({ counts, size = "md" }: { counts: ModuleCounts; size?: "sm" | "md" }) {
  return (
    <span className="inline-grid grid-cols-4 gap-1" role="list" aria-label="Four quadrants">
      {QUADRANTS.map((q) => {
        const n = counts[q.key], I = ICON[q.key];
        return (
          <span key={q.key} role="listitem" data-quadrant={q.key} data-count={n} title={`${q.label}: ${n || "missing"}`} aria-label={`${q.label}: ${n ? n : "missing"}`}
            className={cn("flex items-center justify-center gap-0.5 rounded-md font-semibold", size === "sm" ? "h-6 w-9 text-[10px]" : "h-8 w-12 text-xs", n ? "text-white" : "border border-dashed border-destructive/60 bg-destructive/5 text-destructive")}
            style={n ? { background: TONE[q.key] } : undefined}>
            <I className="h-3.5 w-3.5" aria-hidden />{n ? n : <X className="h-3 w-3" aria-hidden />}
          </span>
        );
      })}
    </span>
  );
}

export function QuadrantLegend() {
  return (
    <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground">
      {QUADRANTS.map((q) => { const I = ICON[q.key]; return <li key={q.key} className="flex items-center gap-1"><span className="flex h-5 w-5 items-center justify-center rounded text-white" style={{ background: TONE[q.key] }}><I className="h-3 w-3" aria-hidden /></span>{q.label}</li>; })}
      <li className="flex items-center gap-1"><span className="flex h-5 w-5 items-center justify-center rounded border border-dashed border-destructive/60 text-destructive"><X className="h-3 w-3" aria-hidden /></span>Missing</li>
      <li className="flex items-center gap-1"><Check className="h-4 w-4" aria-hidden /> Number = items</li>
    </ul>
  );
}
