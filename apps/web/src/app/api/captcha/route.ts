import { NextResponse } from "next/server";
import { createChallenge } from "@/lib/captcha";

export const dynamic = "force-dynamic";

/** A fresh, signed CAPTCHA challenge (solved in the browser, verified once on submit). */
export function GET() {
  return NextResponse.json(createChallenge(), { headers: { "Cache-Control": "no-store" } });
}
