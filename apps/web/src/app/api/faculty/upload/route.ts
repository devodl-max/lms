import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { parseScormManifest } from "@/lib/faculty/adapters";
import { logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 500 * 1024 * 1024;
const safeName = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);

/**
 * POST multipart: file, subjectId, chapterId[, manifest (imsmanifest.xml)][, manifestOnly=1]
 * Stores under content/<subjectId>/<chapterId>/<timestamp>-<name> using the RLS client (staff storage policy).
 */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || !user.roles.some((r) => r === "faculty" || r === "admin" || r === "super_admin")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const form = await req.formData();
  const parsed = z.object({ subjectId: z.string().uuid(), chapterId: z.string().uuid(), manifestOnly: z.string().optional() }).safeParse({ subjectId: form.get("subjectId"), chapterId: form.get("chapterId"), manifestOnly: form.get("manifestOnly") ?? undefined });
  if (!parsed.success) return NextResponse.json({ error: "subjectId and chapterId are required" }, { status: 400 });
  const { subjectId, chapterId, manifestOnly } = parsed.data;
  const supabase = await createClient();

  // Faculty must be assigned to the subject and the chapter must belong to it.
  const [{ data: sf }, { data: ch }] = await Promise.all([
    supabase.from("subject_faculty").select("id").eq("subject_id", subjectId).eq("faculty_id", user.id).limit(1),
    supabase.from("chapters").select("id, module:modules!inner(subject_id)").eq("id", chapterId).eq("module.subject_id", subjectId).maybeSingle(),
  ]);
  if (!sf?.length && !user.roles.some((r) => r === "admin" || r === "super_admin")) return NextResponse.json({ error: "Not assigned to this subject" }, { status: 403 });
  if (!ch) return NextResponse.json({ error: "Chapter not in subject" }, { status: 400 });

  let manifest: unknown = null;
  const manifestFile = form.get("manifest");
  if (manifestFile instanceof File && manifestFile.size > 0 && manifestFile.size < 5 * 1024 * 1024) {
    try { manifest = await parseScormManifest(await manifestFile.text()); } catch (e) { return NextResponse.json({ error: "Manifest parse failed: " + (e as Error).message }, { status: 400 }); }
  }
  if (manifestOnly) return NextResponse.json({ manifest });

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File exceeds 500 MB" }, { status: 413 });
  const path = `${subjectId}/${chapterId}/${Date.now()}-${safeName(file.name || "upload")}`;
  const { error } = await supabase.storage.from("content").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const { data: signed } = await supabase.storage.from("content").createSignedUrl(path, 3600);
  await logActivity("content.upload", "storage_object", path, { subjectId, chapterId, size: file.size, type: file.type });
  return NextResponse.json({ path, signedUrl: signed?.signedUrl ?? null, size: file.size, manifest });
}
