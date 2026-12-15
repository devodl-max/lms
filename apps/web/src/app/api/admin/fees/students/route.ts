import { NextResponse, type NextRequest } from "next/server";
import { safeSearch } from "@/lib/utils";
import { getSessionUser, createAdminClient } from "@/lib/supabase/server";

/** Admin-only student search for pickers: ?q=<name|email|enrolment id> → top 10. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => ["admin", "super_admin"].includes(r))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const q = safeSearch(req.nextUrl.searchParams.get("q"));
  if (q.length < 2) return NextResponse.json({ items: [] });
  const admin = createAdminClient();
  const { data: byEnrol } = await admin.from("enrolments").select("student_id, enrolment_id").ilike("enrolment_id", `%${q}%`).limit(10);
  const ids = (byEnrol ?? []).map((e) => e.student_id);
  const { data: profiles } = await admin.from("profiles").select("id, full_name, email").or(`full_name.ilike.%${q}%,email.ilike.%${q}%${ids.length ? `,id.in.(${ids.join(",")})` : ""}`).contains("roles", ["student"]).limit(10);
  const items = (profiles ?? []).map((p) => ({ id: p.id, name: p.full_name, email: p.email, enrolment: (byEnrol ?? []).find((e) => e.student_id === p.id)?.enrolment_id ?? null }));
  return NextResponse.json({ items });
}
