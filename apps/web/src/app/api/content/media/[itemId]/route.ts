import { NextResponse } from "next/server";
import { fetchItemBytes, viewableItem } from "@/lib/content/media";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TYPES: Record<string, string> = { video: "video/mp4", audio: "audio/mpeg", pdf: "application/pdf" };

/**
 * Streams a content item's bytes to a signed-in user who may view it. The source link (Google Drive,
 * storage, URL) never reaches the browser. Range requests pass through so video seeking works.
 * Sent inline and uncacheable; the portal shows it in its own player / viewer without a download control.
 */
export async function GET(req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await ctx.params;
  const access = await viewableItem(itemId);
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Direct navigation (typing the address) is refused; the portal's player and viewer send fetch/media requests.
  const dest = req.headers.get("sec-fetch-dest");
  if (dest === "document") return NextResponse.json({ error: "Open this material from the chapter page." }, { status: 403 });

  let upstream: Response;
  try {
    upstream = await fetchItemBytes(access.item, req.headers.get("range"));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: `Source returned ${upstream.status}` }, { status: 502 });

  const headers = new Headers();
  const upType = upstream.headers.get("content-type");
  headers.set("Content-Type", upType && !upType.startsWith("text/html") && upType !== "application/octet-stream" ? upType : TYPES[access.item.type] ?? "application/octet-stream");
  for (const h of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has("accept-ranges")) headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Disposition", "inline");
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(upstream.body, { status: upstream.status, headers });
}
