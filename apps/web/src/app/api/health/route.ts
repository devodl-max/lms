import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Health endpoint for uptime monitors: checks DB reachability and reports adapter modes. */
export async function GET() {
  const started = Date.now();
  let db = "ok";
  try {
    const { error } = await createAdminClient().from("platform_settings").select("key").limit(1);
    if (error) db = "error: " + error.message;
  } catch (e) {
    db = "error: " + (e as Error).message;
  }
  const adapters = Object.fromEntries(["PAYMENT", "SMS", "EMAIL", "VIDEO", "VIDEO_BACKUP", "PROCTORING", "TURNITIN", "IDENTITY", "MEETINGS", "WORKSPACE", "ERP"].map((k) => [k.toLowerCase(), process.env["ADAPTER_" + k] ?? "mock"]));
  const body = { status: db === "ok" ? "ok" : "degraded", db, latency_ms: Date.now() - started, version: process.env.npm_package_version ?? "1.0.0", region: "ap-south-1", adapters, time: new Date().toISOString() };
  return NextResponse.json(body, { status: db === "ok" ? 200 : 503 });
}
