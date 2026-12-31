import { NextResponse } from "next/server";
import { recordProctoringEvent, saveEvidenceSnapshot } from "@/app/exam/[examId]/actions";

export const runtime = "nodejs";

/**
 * In-app proctoring flags and evidence snapshots from the exam room. A plain route rather than a server action:
 * server actions from one page run one after another, and a snapshot upload must never hold up an autosave or the
 * final submit. Auth and validation are the same as the actions (they run here as ordinary server functions).
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }
  const r = body.kind === "snapshot"
    ? await saveEvidenceSnapshot(body as Parameters<typeof saveEvidenceSnapshot>[0])
    : await recordProctoringEvent(body as Parameters<typeof recordProctoringEvent>[0]);
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
