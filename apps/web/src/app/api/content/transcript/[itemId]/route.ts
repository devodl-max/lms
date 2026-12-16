import { NextResponse } from "next/server";
import { viewableItem } from "@/lib/content/media";
import { logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Video transcript as a downloadable text file (the one download learners are allowed). */
export async function GET(_req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await ctx.params;
  const access = await viewableItem(itemId);
  if (!access || access.item.type !== "video" || !access.item.transcript?.trim()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await logActivity("content.transcript_download", "content_item", itemId);
  const name = access.item.title.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80) || "transcript";
  const body = `${access.item.title}\nTranscript\n\n${access.item.transcript.trim()}\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-transcript.txt"`, "Cache-Control": "private, no-store" } });
}
