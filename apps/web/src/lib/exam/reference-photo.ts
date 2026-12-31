import "server-only";
import { createAdminClient } from "@/lib/supabase/server";

const IMAGE = /\.(jpe?g|png|webp)$/i;
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * The photo a candidate's exam selfie is compared with: the photo uploaded with their admission application (when it
 * is an image and was not rejected), else a profile photo kept in our own storage. External avatars are not used.
 * Returned as a data URL so the browser can compare faces without a cross-origin fetch.
 */
export async function loadReferencePhoto(studentId: string): Promise<{ dataUrl: string; ref: string } | null> {
  const admin = createAdminClient();
  const candidates: string[] = [];

  const { data: apps } = await admin.from("applications").select("id").eq("user_id", studentId).order("created_at", { ascending: false }).limit(5);
  const appIds = (apps ?? []).map((a) => a.id);
  if (appIds.length) {
    const { data: docs } = await admin.from("application_documents").select("file_ref, verification_status, created_at").in("application_id", appIds).eq("type", "photo").neq("verification_status", "rejected").order("created_at", { ascending: false });
    for (const d of docs ?? []) if (IMAGE.test(d.file_ref)) candidates.push(d.file_ref);
  }

  const { data: profile } = await admin.from("profiles").select("photo_url").eq("id", studentId).maybeSingle();
  const url = profile?.photo_url ?? "";
  const host = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host; } catch { return ""; } })();
  const m = /^https?:\/\/([^/]+)\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^?]+)/.exec(url);
  if (m && m[1] === host) candidates.push(decodeURIComponent(m[2]!));
  else if (url && !/^https?:/i.test(url) && IMAGE.test(url)) candidates.push(url);

  for (const ref of candidates) {
    const [bucket, ...rest] = ref.split("/");
    if (!bucket || !rest.length) continue;
    const { data: blob } = await admin.storage.from(bucket).download(rest.join("/"));
    if (!blob || blob.size > MAX_BYTES) continue;
    const type = blob.type && blob.type.startsWith("image/") ? blob.type : ref.toLowerCase().endsWith(".png") ? "image/png" : ref.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
    const b64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
    return { dataUrl: `data:${type};base64,${b64}`, ref };
  }
  return null;
}
