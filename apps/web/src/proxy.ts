import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // everything except static assets, images, API webhooks and public verification pages
    "/((?!_next/static|_next/image|favicon.ico|brand/|icons/|manifest.webmanifest|sw.js|api/webhooks|api/v1|api/health|verify/|.*\\.(?:png|jpg|jpeg|webp|svg|ico|css|js)$).*)",
  ],
};
