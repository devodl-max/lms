import Link from "next/link";
import type { Metadata } from "next";
import { Activity, Database, Server, Video, CreditCard, MessageSquare, Eye, Wrench, History, ShieldCheck } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { EmptyState } from "@/components/ui/blocks";
import { GET as healthRoute } from "@/app/api/health/route";
import { createAdminClient } from "@/lib/supabase/server";
import { cn, fmtDateTime, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "System status" };
export const dynamic = "force-dynamic";

type Health = { status: string; db?: string; latency_ms?: number; version?: string; region?: string; adapters?: Record<string, string>; time?: string; components?: Record<string, string> | { id?: string; name: string; status: string; latency_ms?: number; detail?: string }[] };

async function loadHealth(): Promise<Health> {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100";
  try {
    const res = await fetch(`${base}/api/status`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (res.ok) return (await res.json()) as Health;
  } catch {
    /* no /api/status yet → health */
  }
  try {
    const res = await healthRoute();
    return (await res.json()) as Health;
  } catch (e) {
    return { status: "down", db: "error: " + (e as Error).message };
  }
}

function Dot({ state }: { state: "ok" | "warn" | "down" }) {
  const c = { ok: "bg-green", warn: "bg-gold", down: "bg-destructive" }[state];
  return <span className={cn("relative inline-flex h-3 w-3 rounded-full", c)}><span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", c)} /></span>;
}

export default async function StatusPage() {
  const h = await loadHealth();
  const dbOk = (h.db ?? "ok").startsWith("ok") || h.status === "ok";
  const adapterState = (v?: string) => (v && v !== "mock" ? "ok" : "warn") as "ok" | "warn";
  const components: { name: string; icon: typeof Database; state: "ok" | "warn" | "down"; note: string }[] = [
    { name: "Web portal", icon: Server, state: "ok", note: `v${h.version ?? "1.0.0"} · ${h.region ?? "ap-south-1"}` },
    { name: "Database & auth", icon: Database, state: dbOk ? "ok" : "down", note: dbOk ? `Supabase · ${h.latency_ms ?? 0} ms` : (h.db ?? "unreachable") },
    { name: "Video streaming", icon: Video, state: adapterState(h.adapters?.video), note: `${titleCase(h.adapters?.video ?? "mock")} · backup ${titleCase(h.adapters?.video_backup ?? "mock")}` },
    { name: "Live classes (Teams)", icon: MessageSquare, state: adapterState(h.adapters?.meetings), note: titleCase(h.adapters?.meetings ?? "mock") },
    { name: "Payments", icon: CreditCard, state: adapterState(h.adapters?.payment), note: titleCase(h.adapters?.payment ?? "mock") },
    { name: "Proctoring", icon: Eye, state: adapterState(h.adapters?.proctoring), note: titleCase(h.adapters?.proctoring ?? "mock") },
    { name: "SMS / Email", icon: MessageSquare, state: adapterState(h.adapters?.sms) === "ok" || adapterState(h.adapters?.email) === "ok" ? "ok" : "warn", note: `${titleCase(h.adapters?.sms ?? "mock")} / ${titleCase(h.adapters?.email ?? "mock")}` },
  ];
  const toState = (v: string): "ok" | "warn" | "down" => (v === "ok" || v === "operational" ? "ok" : v === "degraded" ? "warn" : "down");
  if (Array.isArray(h.components)) {
    // /api/status reports live checks for web, db, storage, auth, jobs: they replace the two static rows above.
    components.splice(0, 2, ...h.components.map((c) => ({ name: c.name, icon: c.id === "db" ? Database : c.id === "web" ? Server : Activity, state: toState(c.status), note: c.detail ?? (c.latency_ms ? `${titleCase(c.status)} · ${c.latency_ms} ms` : titleCase(c.status)) })));
  } else if (h.components) {
    for (const [k, v] of Object.entries(h.components)) components.push({ name: titleCase(k), icon: Activity, state: toState(v), note: v });
  }
  const overall: "ok" | "warn" | "down" = components.some((c) => c.state === "down") ? "down" : components.some((c) => c.state === "warn") ? "warn" : "ok";

  let maintenance: string | null = null;
  try {
    const { data } = await createAdminClient().from("platform_settings").select("value").eq("key", "maintenance_window").maybeSingle();
    maintenance = typeof data?.value === "string" ? data.value : data?.value ? JSON.stringify(data.value) : null;
  } catch { /* optional */ }

  return (
    <PublicShell>
      <PublicHero title="System status" subtitle={`Checked ${fmtDateTime(h.time ?? new Date())} · auto-refresh on reload`} icon={Activity} />
      <div className={cn("mb-6 flex items-center gap-3 rounded-2xl border p-4 text-sm font-semibold", overall === "ok" ? "border-green/40 bg-green/10 text-green" : overall === "warn" ? "border-gold/60 bg-gold/10 text-ink" : "border-destructive/40 bg-destructive/10 text-destructive")}>
        <Dot state={overall} /> {overall === "ok" ? "All systems operational" : overall === "warn" ? "Operational — some integrations run in mock mode" : "Service disruption detected"}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {components.map((c) => (
          <div key={c.name} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><c.icon className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1"><div className="font-semibold">{c.name}</div><div className="truncate text-xs text-muted-foreground">{c.note}</div></div>
            <Dot state={c.state} />
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5">
          <div className="mb-2 flex items-center gap-2 font-semibold"><Wrench className="h-4 w-4 text-primary" /> Scheduled maintenance</div>
          <p className="text-sm text-muted-foreground">{maintenance ?? "Routine maintenance window: Sundays 02:00–04:00 IST. Live classes and exams are never scheduled in this window; the portal may be read-only for a few minutes."}</p>
        </div>
        <div className="rounded-2xl border bg-card p-5">
          <div className="mb-2 flex items-center gap-2 font-semibold"><History className="h-4 w-4 text-primary" /> Recent incidents</div>
          <EmptyState icon={ShieldCheck} title="No incidents in the last 90 days" className="py-6" />
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Uptime target 99.5% monthly (see <Link href="/policies/uptime-sla" className="underline">Uptime SLA</Link>). Monitors poll <code>/api/health</code> every minute.</p>
    </PublicShell>
  );
}
