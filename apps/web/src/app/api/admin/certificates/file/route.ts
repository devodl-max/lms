import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";

const BUCKETS = new Set(["certificates", "receipts", "compliance"]);

/** Admin-only: redirect to a short-lived signed URL for a stored PDF (hall tickets, marksheets, certificates, receipts, policy files). */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => ["admin", "super_admin"].includes(r))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const bucket = req.nextUrl.searchParams.get("bucket") ?? "certificates";
  const path = req.nextUrl.searchParams.get("path") ?? "";
  if (!BUCKETS.has(bucket) || !path || path.includes("..")) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, 300);
  if (error || !data) return NextResponse.json({ error: error?.message ?? "not found" }, { status: 404 });
  await logActivity("admin.file.download", bucket, path);
  return NextResponse.redirect(data.signedUrl);
}
