import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, CheckCircle2, AlertTriangle, Layers } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Tile, Ring } from "@/components/viz";
import { loadCoverage } from "@/lib/coverage/load";
import { completeShare, missing, QUADRANTS } from "@/lib/coverage/rules";
import { Quadrants, QuadrantLegend } from "@/components/coverage/quadrants";
import { cn } from "@/lib/utils";
import { adminCtx } from "../_components/p2-lib";

export const metadata: Metadata = { title: "Course coverage" };
export const dynamic = "force-dynamic";

/** Four-quadrant coverage: every module of every subject should have e-material, video, discussion and a self-assessment. */
export default async function CoveragePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin } = await adminCtx();
  const sp = await searchParams;
  const { data: programs } = await admin.from("programs").select("id, code").order("code");
  const program = typeof sp.program === "string" && (programs ?? []).some((p) => p.id === sp.program) ? sp.program : programs?.[0]?.id;
  const gapsOnly = sp.gaps === "1";
  const subjects = program ? await loadCoverage({ programId: program }) : [];
  const mods = subjects.flatMap((s) => s.modules);
  const gaps = mods.filter((m) => missing(m.counts).length);
  const byQuadrant = QUADRANTS.map((q) => ({ ...q, n: mods.filter((m) => !m.counts[q.key]).length }));
  return (
    <div>
      <PageHeader title="Course coverage" subtitle="Each module needs four quadrants: e-material, video, discussion and self-assessment." icon={LayoutGrid} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Programme">{(programs ?? []).map((p) => <Link key={p.id} href={`/admin/coverage?program=${p.id}`} aria-current={p.id === program ? "page" : undefined} className={cn("rounded-full border px-3 py-1 text-sm font-semibold", p.id === program ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{p.code}</Link>)}</nav>
      <div className="mb-5 grid gap-3 md:grid-cols-[auto_1fr]">
        <div className="ssu-card flex items-center gap-4 p-4"><Ring value={completeShare(mods.map((m) => m.counts))} tone={4} /><div><div className="font-semibold">Modules complete</div><div className="text-xs text-muted-foreground">{mods.length - gaps.length} of {mods.length}</div></div></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile icon={Layers} value={subjects.length} label="Subjects" tone={2} />
          <Tile icon={CheckCircle2} value={mods.length - gaps.length} label="Complete modules" tone={4} />
          <Tile icon={AlertTriangle} value={gaps.length} label="Modules with gaps" tone={1} href={`/admin/coverage?program=${program ?? ""}&gaps=1`} />
          <div className="ssu-card p-3 text-xs"><div className="mb-1 font-semibold">Missing by quadrant</div>{byQuadrant.map((q) => <div key={q.key} className="flex justify-between"><span>{q.label}</span><b>{q.n}</b></div>)}</div>
        </div>
      </div>
      <div className="mb-3 flex items-center justify-between gap-2"><QuadrantLegend /><Link href={`/admin/coverage?program=${program ?? ""}${gapsOnly ? "" : "&gaps=1"}`} className="text-sm font-semibold text-primary">{gapsOnly ? "Show all" : "Gaps only"}</Link></div>
      {!subjects.length ? <EmptyState icon={LayoutGrid} title="No subjects in this programme" /> : (
        <div className="grid gap-3 lg:grid-cols-2" data-testid="coverage">
          {subjects.map((s) => {
            const list = gapsOnly ? s.modules.filter((m) => missing(m.counts).length) : s.modules;
            if (gapsOnly && !list.length) return null;
            return (
              <section key={s.id} className="ssu-card p-4" aria-label={s.code}>
                <h2 className="mb-2 flex items-baseline gap-2"><Link href={`/admin/programs/${program}/subjects/${s.id}`} className="font-semibold hover:underline">{s.code} · {s.name}</Link><span className="ml-auto text-xs text-muted-foreground">Sem {s.semester ?? "–"} · {completeShare(s.modules.map((m) => m.counts))}% complete</span></h2>
                {!list.length ? <p className="text-sm text-muted-foreground">No modules yet.</p> : <ul className="space-y-1.5">{list.map((m) => <li key={m.id} className="flex items-center gap-3 text-sm" data-testid="coverage-module"><span className="min-w-0 flex-1 truncate">{m.order}. {m.title}</span><Quadrants counts={m.counts} size="sm" /></li>)}</ul>}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
