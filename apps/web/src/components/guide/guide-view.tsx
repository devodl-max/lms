import Link from "next/link";
import { CheckCircle2, Circle, Trophy, ArrowRight, type LucideIcon } from "lucide-react";
import { Ring } from "@/components/viz";
import { cn } from "@/lib/utils";
import type { Quest } from "@/lib/guide";

export type Tip = { icon: LucideIcon; title: string; text: string; href: string };
export type Step = { icon: LucideIcon; label: string };

/** LMS Guide: a quest board that fills in from real activity, a flow map and short how-to cards. */
export function GuideView({ quests, tips, flow, flowTitle }: { quests: Quest[]; tips: Tip[]; flow: Step[]; flowTitle: string }) {
  const done = quests.filter((q) => q.done);
  const xp = done.reduce((a, q) => a + q.xp, 0), total = quests.reduce((a, q) => a + q.xp, 0);
  const pct = Math.round((100 * done.length) / Math.max(1, quests.length));
  return (
    <div className="space-y-6" data-testid="lms-guide">
      <section className="ssu-card flex flex-wrap items-center gap-5 p-5">
        <Ring value={pct} size={104} label={`${done.length}/${quests.length}`} sub="quests" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold">{pct === 100 ? "Guide complete. You're a pro!" : done.length ? "Nice start. Keep going!" : "Start your first quest"}</h2>
          <p className="text-sm text-muted-foreground">Each quest ticks itself off when you do it. <b className="text-foreground">{xp}</b> of {total} XP collected.</p>
        </div>
        {pct === 100 ? <Trophy className="h-12 w-12 text-gold" aria-label="All quests done" /> : null}
      </section>

      <section aria-label="Quests">
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="quests">
          {quests.map((q, i) => (
            <li key={q.key}>
              <Link href={q.href} className={cn("ssu-card flex h-full items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md", q.done && "bg-[color:var(--viz-4)]/8")} data-done={q.done}>
                {q.done ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" style={{ color: "var(--viz-4)" }} aria-label="Done" /> : <span className="relative mt-0.5 shrink-0"><Circle className="h-6 w-6 text-muted-foreground" aria-hidden /><span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold">{i + 1}</span></span>}
                <span className="min-w-0 flex-1"><span className={cn("block font-semibold", q.done && "line-through decoration-2 opacity-70")}>{q.title}</span><span className="block text-xs text-muted-foreground">{q.how}</span></span>
                <span className="shrink-0 rounded-full bg-gold/20 px-2 py-0.5 text-xs font-bold">+{q.xp}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section id="flow" aria-label={flowTitle} className="ssu-card p-5">
        <h2 className="mb-4 font-display text-lg font-semibold">{flowTitle}</h2>
        <ol className="flex flex-wrap items-center gap-2">
          {flow.map((s, i) => (
            <li key={s.label} className="flex items-center gap-2">
              <span className="flex flex-col items-center gap-1 text-center"><span className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow" style={{ background: `var(--viz-${(i % 4) + 1})` }}><s.icon className="h-5 w-5" aria-hidden /></span><span className="w-20 text-[11px] font-medium leading-tight">{s.label}</span></span>
              {i < flow.length - 1 ? <ArrowRight className="mb-5 h-4 w-4 text-muted-foreground" aria-hidden /> : null}
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Tips" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tips.map((t) => (
          <Link key={t.title} href={t.href} className="ssu-card p-4 transition hover:shadow-md"><t.icon className="mb-2 h-6 w-6 text-primary" aria-hidden /><span className="block font-semibold">{t.title}</span><span className="text-sm text-muted-foreground">{t.text}</span></Link>
        ))}
      </section>
    </div>
  );
}
