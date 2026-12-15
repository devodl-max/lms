import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";

const MAX_BYTES = 50 * 1024 * 1024;
const ALLOWED = /\.(pdf|docx?|pptx?|zip|png|jpe?g|txt|xlsx|csv)$/i;

/** Uploads an assignment file to the private `submissions` bucket under <studentId>/<assignmentId>/attempt<n>/ using the RLS client. */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const form = await req.formData();
  const file = form.get("file");
  const assignmentId = String(form.get("assignment_id") ?? "");
  const attemptNo = Math.max(1, Number(form.get("attempt_no") ?? 1));
  if (!(file instanceof File) || !assignmentId) return NextResponse.json({ error: "file and assignment_id required" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File larger than 50 MB" }, { status: 413 });
  if (!ALLOWED.test(file.name)) return NextResponse.json({ error: "File type not allowed" }, { status: 415 });
  const { data: a } = await supabase.from("assignments").select("id").eq("id", assignmentId).maybeSingle();
  if (!a) return NextResponse.json({ error: "assignment not visible" }, { status: 403 });
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
  const path = `${user.id}/${assignmentId}/attempt${attemptNo}/${Date.now()}-${safe}`;
  const { error } = await supabase.storage.from("submissions").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logActivity("assignment.upload", "assignment", assignmentId, { path, size: file.size });
  return NextResponse.json({ path });
}
