import { NextResponse, type NextRequest } from "next/server";
import Papa from "papaparse";
import { getSessionUser, createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** CSV export of activity_logs with the same filters as /admin/audit (max 10k rows). */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => ["admin", "super_admin"].includes(r))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const admin = createAdminClient();
  let q = admin.from("activity_logs").select("id, created_at, user_id, role, action, entity_type, entity_id, ip, user_agent, device_fingerprint, meta").order("created_at", { ascending: false }).limit(10000);
  const userQ = sp.get("user") ?? "";
  if (userQ) {
    const { data: ps } = await admin.from("profiles").select("id").or(`full_name.ilike.%${userQ}%,email.ilike.%${userQ}%`).limit(200);
    q = q.in("user_id", (ps ?? []).map((p) => p.id).concat(["00000000-0000-0000-0000-000000000000"]));
  }
  if (sp.get("role")) q = q.ilike("role", `%${sp.get("role")}%`);
  if (sp.get("action")) q = q.ilike("action", `${sp.get("action")}%`);
  if (sp.get("entity")) q = q.eq("entity_type", sp.get("entity")!);
  if (sp.get("ip")) q = q.eq("ip", sp.get("ip")!);
  if (sp.get("from")) q = q.gte("created_at", sp.get("from")!);
  if (sp.get("to")) q = q.lte("created_at", sp.get("to")! + "T23:59:59");
  const { data } = await q;
  const ids = Array.from(new Set((data ?? []).map((r) => r.user_id).filter(Boolean))) as string[];
  const { data: profiles } = ids.length ? await admin.from("profiles").select("id, full_name, email").in("id", ids.slice(0, 1000)) : { data: [] };
  const rows = (data ?? []).map((r) => { const p = (profiles ?? []).find((x) => x.id === r.user_id); return { id: r.id, at: r.created_at, user: p?.full_name ?? "", email: p?.email ?? "", role: r.role ?? "", action: r.action, entity_type: r.entity_type ?? "", entity_id: r.entity_id ?? "", ip: r.ip ?? "", user_agent: r.user_agent ?? "", device_fingerprint: r.device_fingerprint ?? "", meta: JSON.stringify(r.meta ?? {}) }; });
  await logActivity("admin.audit.export", "activity_logs", undefined, { rows: rows.length });
  const csv = Papa.unparse(rows);
  return new NextResponse("﻿" + csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="ssu-audit-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
