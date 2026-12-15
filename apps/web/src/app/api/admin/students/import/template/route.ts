import { NextResponse, type NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser, createAdminClient } from "@/lib/supabase/server";
import { hasRole } from "@/lib/auth";
import { toCsv } from "@/app/admin/_components/p1-lib";

export const dynamic = "force-dynamic";

export const IMPORT_COLUMNS = ["name", "email", "mobile", "program_code", "batch_label", "dob", "gender", "category", "fee_paid", "address", "password"] as const;

/** Downloads the bulk-import template (CSV or XLSX) with one example row using a real program/batch when available. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!hasRole(user, ["admin", "super_admin"])) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const db = createAdminClient();
  const { data: batch } = await db.from("batches").select("intake_label, programs(code)").order("start_date", { ascending: false }).limit(1).maybeSingle();
  const example = ["Ananya Sharma", "ananya.sharma@example.com", "9876543210", batch?.programs?.code ?? "MBA", batch?.intake_label ?? "Jul-2026", "2001-05-14", "Female", "General", "no", "Bhubaneswar, Odisha", "Welcome@2026"];
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  if (format === "xlsx") {
    const ws = XLSX.utils.aoa_to_sheet([[...IMPORT_COLUMNS], example]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="student-import-template.xlsx"' } });
  }
  return new NextResponse(toCsv([...IMPORT_COLUMNS], [example]), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="student-import-template.csv"' } });
}
