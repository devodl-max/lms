import { Ban, Eye, Flag, Radio, ShieldCheck } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ActionTile, PageHeader, Section, StatCard } from "@/components/ui/blocks";
import { getLiveSessions } from "./actions";
import { LiveGrid } from "./_components/live-grid";

export const dynamic = "force-dynamic";

export default async function ProctorHome() {
  await requireRole("proctor");
  const admin = createAdminClient();
  const live = await getLiveSessions();
  const sessions = live.ok ? live.sessions : [];
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [{ count: terminated24h }, { count: submitted24h }] = await Promise.all([
    admin.from("exam_attempts").select("id", { count: "exact", head: true }).eq("status", "terminated").gte("submitted_at", since),
    admin.from("exam_attempts").select("id", { count: "exact", head: true }).in("status", ["submitted", "auto_submitted"]).gte("submitted_at", since),
  ]);
  const flaggedNow = sessions.filter((s) => s.flagCount > 0).length;

  return (
    <div>
      <PageHeader title="Live exam monitor" subtitle="AI-proctored sessions in progress. Review flags, add incident notes, terminate on malpractice." icon={Eye} image="/brand/ssu-iconic-building-wide.webp" />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Live sessions" value={sessions.length} icon={Radio} tone="green" hint={live.ok ? `${live.examsNow} exam(s) open now` : undefined} />
        <StatCard label="Flagged now" value={flaggedNow} icon={Flag} tone="gold" />
        <StatCard label="Submitted (24h)" value={submitted24h ?? 0} icon={ShieldCheck} tone="maroon" />
        <StatCard label="Terminated (24h)" value={terminated24h ?? 0} icon={Ban} tone="muted" href="/proctor/incidents?status=terminated" />
      </div>
      <Section title="Sessions in progress">
        <LiveGrid initial={sessions} initialServerNow={live.ok ? live.serverNow : new Date().toISOString()} />
      </Section>
      <div className="grid gap-4 sm:grid-cols-2">
        <ActionTile title="Incident reports" description="All flagged attempts, filters and CSV export" icon={Flag} href="/proctor/incidents" tone="gold" />
        <ActionTile title="Retention & legal hold" description="Proctoring data is kept 5 years; set legal holds per attempt" icon={ShieldCheck} href="/proctor/incidents?severity=high" tone="green" />
      </div>
    </div>
  );
}
