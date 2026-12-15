import { NextResponse, type NextRequest } from "next/server";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { getSessionUser, createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { REPORTS, isReportKey, type ReportFilters } from "@/lib/reports";
import { buildDocPdf } from "@/app/admin/_components/p2-lib";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/admin/reports?report=<key>&format=csv|xlsx|pdf|json&program=&batch=&from=&to=
 * Admin-only report export (max 10k rows per report; PDF truncated to 1,000 rows).
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => ["admin", "super_admin"].includes(r))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const key = sp.get("report") ?? "";
  if (!isReportKey(key)) return NextResponse.json({ error: "unknown report" }, { status: 400 });
  const format = (sp.get("format") ?? "csv").toLowerCase();
  const f: ReportFilters = { program: sp.get("program") || undefined, batch: sp.get("batch") || undefined, from: sp.get("from") || undefined, to: sp.get("to") || undefined };
  const def = REPORTS[key];
  const admin = createAdminClient();
  const result = await def.run(admin, f);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `ssu-${key}-${stamp}`;
  await logActivity("admin.report.export", "report", key, { format, rows: result.rows.length, ...f });

  if (format === "json") return NextResponse.json(result);
  if (format === "xlsx") {
    const ws = XLSX.utils.json_to_sheet(result.rows, { header: result.columns });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, def.label.slice(0, 30));
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${base}.xlsx"` } });
  }
  if (format === "pdf") {
    const bytes = await buildDocPdf({
      title: `${def.label} report`,
      subtitle: `${def.description} Filters: ${Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(", ") || "none"} · ${result.rows.length} rows${result.rows.length > 1000 ? " (first 1,000 shown)" : ""}`,
      table: { headers: result.columns.slice(0, 9), rows: result.rows.slice(0, 1000).map((r) => result.columns.slice(0, 9).map((c) => (r[c] == null ? "" : String(r[c])))) },
      landscape: result.columns.length > 5,
    });
    return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${base}.pdf"` } });
  }
  const csv = Papa.unparse({ fields: result.columns, data: result.rows.map((r) => result.columns.map((c) => r[c] ?? "")) });
  return new NextResponse("﻿" + csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${base}.csv"` } });
}
