import "server-only";
import { createSign } from "node:crypto";
import { createAdminClient, createClient, getSessionUser } from "@/lib/supabase/server";

/**
 * Protected media delivery for learning content.
 *
 * Learners never receive a video or file link: the page points the player / viewer at
 * /api/content/media/<itemId>, and that route streams the bytes after checking access.
 * Sources, in order:
 *   1. an uploaded file in the private `content` bucket (`file_ref`)
 *   2. a Google Drive file (`primary_url` = drive.google.com/... or docs.google.com/...), read with the
 *      Drive API using a service account (GOOGLE_SERVICE_ACCOUNT_JSON, drive.readonly) or, for files shared
 *      "anyone with the link", an API key (GOOGLE_DRIVE_API_KEY)
 *   3. any other https URL (fetched server-side, so the address is still hidden)
 * HLS / YouTube / Bunny URLs are not proxied: they are streamed by their own players.
 */

export const isDriveUrl = (u?: string | null) => !!u && /^https:\/\/(drive|docs)\.google\.com\//i.test(u);

export function driveFileId(u?: string | null): string | null {
  if (!u) return null;
  const m = u.match(/\/d\/([A-Za-z0-9_-]{10,})/) ?? u.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  return m?.[1] ?? null;
}

/** Items whose bytes go through the media route (everything except streaming-service URLs). */
export function proxiedSource(item: { primary_url: string | null; file_ref: string | null }): boolean {
  if (item.file_ref) return true;
  const u = item.primary_url;
  if (!u) return false;
  if (/\.m3u8(\?|$)/i.test(u) || /youtube\.com|youtu\.be|vimeo\.com|b-cdn\.net|mediadelivery\.net/i.test(u)) return false;
  return true;
}

export const mediaUrl = (itemId: string) => `/api/content/media/${itemId}`;

// ---------------- Google Drive auth ----------------
let driveToken: { value: string; expiresAt: number } | null = null;

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

async function serviceAccountToken(): Promise<string | null> {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  if (driveToken && driveToken.expiresAt > Date.now() + 60_000) return driveToken.value;
  const sa = JSON.parse(raw) as { client_email: string; private_key: string; token_uri?: string };
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/drive.readonly", aud: sa.token_uri ?? "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${b64url(signer.sign(sa.private_key.replace(/\\n/g, "\n")))}`;
  const res = await fetch(sa.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!res.ok) throw new Error(`Google token failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  driveToken = { value: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

export function driveConfigured(): boolean {
  return !!(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_DRIVE_API_KEY);
}

/** Fetch a Drive file's bytes (optionally a byte range). */
export async function fetchDriveFile(fileId: string, range?: string | null): Promise<Response> {
  const token = await serviceAccountToken();
  const key = process.env.GOOGLE_DRIVE_API_KEY;
  if (!token && !key) throw new Error("Google Drive is not configured (set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_DRIVE_API_KEY)");
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true${!token && key ? `&key=${encodeURIComponent(key)}` : ""}`;
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (range) headers.Range = range;
  return fetch(url, { headers });
}

/** Fetch an item's bytes from wherever it lives, forwarding a Range header. */
export async function fetchItemBytes(item: { primary_url: string | null; file_ref: string | null }, range?: string | null): Promise<Response> {
  if (item.file_ref) {
    const { data, error } = await createAdminClient().storage.from("content").createSignedUrl(item.file_ref, 120);
    if (error || !data?.signedUrl) throw new Error(error?.message ?? "File not found");
    return fetch(data.signedUrl, { headers: range ? { Range: range } : {} });
  }
  if (isDriveUrl(item.primary_url)) {
    const id = driveFileId(item.primary_url);
    if (!id) throw new Error("Not a Google Drive file link");
    return fetchDriveFile(id, range);
  }
  if (item.primary_url && /^https:\/\//i.test(item.primary_url)) return fetch(item.primary_url, { headers: range ? { Range: range } : {} });
  throw new Error("This item has no file");
}

export type MediaItem = { id: string; type: string; title: string; chapter_id: string; primary_url: string | null; file_ref: string | null; transcript: string | null; subtitles_vtt: string | null };

/**
 * The signed-in user may view this item: staff always; a learner when row-level security lets them read it
 * (their own programme) and its chapter is unlocked for them.
 */
export async function viewableItem(itemId: string): Promise<{ item: MediaItem; user: { id: string; full_name: string; email: string | null; roles: string[] } } | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data: item } = await supabase.from("content_items").select("id, type, title, chapter_id, primary_url, file_ref, transcript, subtitles_vtt, published_at, deleted_at").eq("id", itemId).maybeSingle();
  if (!item || item.deleted_at) return null;
  const staff = user.roles.some((r) => ["faculty", "admin", "super_admin", "mentor", "evaluator"].includes(r));
  if (!staff) {
    if (!item.published_at) return null;
    const { data: unlocked } = await supabase.rpc("chapter_unlocked", { p_chapter_id: item.chapter_id });
    if (unlocked === false) return null;
  }
  return { item: item as MediaItem, user: { id: user.id, full_name: user.full_name, email: user.email ?? null, roles: user.roles } };
}
