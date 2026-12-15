import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/supabase/server";
import { hasRole, logActivity } from "@/lib/auth";
import { incidentsToCsv, loadIncidents } from "@/lib/exam/incidents";

export const runtime = "nodejs";

/** GET /api/exam/incidents.csv?status=&severity=&exam=&from=&to=&q= — proctor/admin CSV export of flagged attempts. */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  if (!hasRole(user, ["proctor", "admin"])) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const filters = { status: sp.get("status") ?? undefined, severity: sp.get("severity") ?? undefined, exam: sp.get("exam") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined, q: sp.get("q") ?? undefined };
  const { incidents } = await loadIncidents(filters, 2000);
  const csv = incidentsToCsv(incidents);
  await logActivity("exam.incidents_export", "exam_attempt", undefined, { rows: incidents.length, filters });
  return new NextResponse("﻿" + csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="proctoring-incidents-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
