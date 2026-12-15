import { cn } from "@/lib/utils";

/** Circular progress ring (pure SVG, usable in Server Components). */
export function ProgressRing({ value, size = 96, stroke = 10, label, sub, tone = "maroon", className }: { value: number; size?: number; stroke?: number; label?: React.ReactNode; sub?: string; tone?: "maroon" | "gold" | "green"; className?: string }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = { maroon: "var(--ssu-maroon)", gold: "var(--ssu-gold)", green: "var(--ssu-green)" }[tone];
  return (
    <div className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--muted)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="text-lg font-bold leading-none">{label ?? `${Math.round(v)}%`}</div>
        {sub ? <div className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{sub}</div> : null}
      </div>
    </div>
  );
}
