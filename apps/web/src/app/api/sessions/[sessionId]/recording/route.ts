import { NextResponse } from "next/server";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

let token: { value: string; expiresAt: number } | null = null;
async function graphToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const res = await fetch(`https://login.microsoftonline.com/${process.env.MS_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.MS_CLIENT_ID ?? "", client_secret: process.env.MS_CLIENT_SECRET ?? "", scope: "https://graph.microsoft.com/.default" }),
  });
  if (!res.ok) throw new Error(`Graph token failed (${res.status})`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

/**
 * Plays a Microsoft Teams class recording (fetched from Graph with the service account's token) to staff,
 * or to a learner enrolled in the class's batch. Range requests pass through for seeking.
 */
export async function GET(req: Request, ctx: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await ctx.params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const admin = createAdminClient();
  const { data: s } = await admin.from("sessions").select("id, recording_url, faculty_id, batch_semesters(batch_id)").eq("id", sessionId).maybeSingle();
  if (!s?.recording_url || !/^https:\/\/graph\.microsoft\.com\//i.test(s.recording_url)) return NextResponse.json({ error: "No recording" }, { status: 404 });
  const staff = user.roles.some((r) => ["faculty", "admin", "super_admin", "mentor"].includes(r));
  if (!staff) {
    const batchId = (s.batch_semesters as unknown as { batch_id: string } | null)?.batch_id;
    const { data: e } = batchId ? await admin.from("enrolments").select("id").eq("student_id", user.id).eq("batch_id", batchId).limit(1).maybeSingle() : { data: null };
    if (!e) return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  let upstream: Response;
  try {
    const range = req.headers.get("range");
    upstream = await fetch(s.recording_url, { headers: { Authorization: `Bearer ${await graphToken()}`, ...(range ? { Range: range } : {}) } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: upstream.status === 404 ? "The recording is no longer available in Teams" : `Teams returned ${upstream.status}` }, { status: upstream.status === 404 ? 404 : 502 });
  if (!req.headers.get("range")) await logActivity("session.recording_view", "session", sessionId);
  const headers = new Headers({ "Content-Type": upstream.headers.get("content-type") ?? "video/mp4", "Content-Disposition": "inline", "Cache-Control": "private, no-store", "Accept-Ranges": "bytes" });
  for (const h of ["content-length", "content-range"]) { const v = upstream.headers.get(h); if (v) headers.set(h, v); }
  return new Response(upstream.body, { status: upstream.status, headers });
}
