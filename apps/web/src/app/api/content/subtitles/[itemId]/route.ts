import { NextResponse } from "next/server";
import { viewableItem } from "@/lib/content/media";

export const dynamic = "force-dynamic";

/** WebVTT subtitles for a video (generated once by the transcription job). */
export async function GET(_req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await ctx.params;
  const access = await viewableItem(itemId);
  if (!access?.item.subtitles_vtt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(access.item.subtitles_vtt, { headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}
