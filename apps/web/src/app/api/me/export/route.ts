import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";

/** Privacy: "download my data" — JSON export of everything the platform holds about the signed-in user. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { data, error } = await supabase.rpc("export_my_data");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logActivity("privacy.export", "profile", user.id);
  return new NextResponse(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="ssu-my-data-${user.id.slice(0, 8)}.json"` } });
}
