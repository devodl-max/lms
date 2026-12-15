import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { loadAdapters } from "@/lib/integrations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ComponentStatus = "operational" | "degraded" | "down";
interface Component {
  id: string;
  name: string;
  status: ComponentStatus;
  latency_ms?: number;
  detail?: string;
}

async function timed(fn: () => Promise<void>): Promise<{ status: ComponentStatus; latency_ms: number; detail?: string }> {
  const t = Date.now();
  try {
    await fn();
    const latency_ms = Date.now() - t;
    return { status: latency_ms > 2500 ? "degraded" : "operational", latency_ms };
  } catch (e) {
    return { status: "down", latency_ms: Date.now() - t, detail: e instanceof Error ? e.message : String(e) };
  }
}

const bootedAt = Date.now();

/** Uptime-page JSON consumed by /status: per-component health for web, db, storage, auth, adapters. */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const components: Component[] = [{ id: "web", name: "Web app (Vercel)", status: "operational", latency_ms: 0 }];

  const db = await timed(async () => {
    const { error } = await createAdminClient().from("platform_settings").select("key").limit(1);
    if (error) throw new Error(error.message);
  });
  components.push({ id: "db", name: "Database (Supabase Postgres, ap-south-1)", ...db });

  const storage = await timed(async () => {
    const { error } = await createAdminClient().storage.listBuckets();
    if (error) throw new Error(error.message);
  });
  components.push({ id: "storage", name: "File storage", ...storage });

  const auth = await timed(async () => {
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" }, cache: "no-store" });
    if (!res.ok) throw new Error(`auth health ${res.status}`);
  });
  components.push({ id: "auth", name: "Authentication", ...auth });

  const keys = ["PAYMENT", "SMS", "EMAIL", "VIDEO", "PROCTORING", "TURNITIN", "MEETINGS", "IDENTITY", "WORKSPACE", "ERP"];
  const modes = Object.fromEntries(keys.map((k) => [k.toLowerCase(), process.env["ADAPTER_" + k] ?? "mock"]));
  const adapters = await loadAdapters();
  components.push({
    id: "adapters",
    name: "Integrations",
    status: adapters ? "operational" : "degraded",
    detail: adapters ? Object.entries(modes).map(([k, v]) => `${k}:${v}`).join(" ") : "adapter package unavailable - mocks in use",
  });

  const functionsUrl = url ? `${url}/functions/v1` : "";
  if (functionsUrl) {
    const fn = await timed(async () => {
      const res = await fetch(`${functionsUrl}/notify-dispatch`, { method: "OPTIONS", cache: "no-store" });
      if (res.status >= 500) throw new Error(`functions ${res.status}`);
    });
    components.push({ id: "functions", name: "Background jobs (Edge Functions)", ...fn });
  }

  const worst: ComponentStatus = components.some((c) => c.status === "down") ? "down" : components.some((c) => c.status === "degraded") ? "degraded" : "operational";
  const body = {
    status: worst === "operational" ? "ok" : worst === "degraded" ? "degraded" : "major_outage",
    overall: worst,
    components,
    uptime_seconds: Math.round((Date.now() - bootedAt) / 1000),
    version: process.env.npm_package_version ?? "1.0.0",
    region: "ap-south-1",
    sla: { target: "99.5%", window: "monthly" },
    time: new Date().toISOString(),
  };
  return NextResponse.json(body, { status: worst === "down" ? 503 : 200, headers: { "cache-control": "no-store" } });
}
