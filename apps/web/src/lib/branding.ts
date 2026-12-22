import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Branding read from platform_settings — the single source for the tagline and editable public content.
 * DEFAULT_TAGLINE is only the offline fallback when the database is unreachable.
 */
/** Signed out after this long without activity. The setting can never go below the floor, so nobody is cut off mid-lesson. */
export const DEFAULT_IDLE_MINUTES = 240;
export const MIN_IDLE_MINUTES = 30;

export const DEFAULT_TAGLINE = "Best of East and West";

export type FounderContent = { title: string; name: string; image: string; about_url: string; body_md: string; quote: string; approved: boolean };

export type Branding = {
  tagline: string;
  /** Enforced platform limits (admin → Settings → Limits). */
  limits: { idleMinutes: number; maxSessions: number; downloadDefault: boolean; socialShare: boolean };
  founder: FounderContent | null;
  helpdesk: { email?: string; phone?: string; hours?: string; address?: string };
};

/** Brand images. The iconic building is the only building image used anywhere. */
export const BRAND_IMG = {
  building: "/brand/ssu-iconic-building.webp",
  buildingJpg: "/brand/ssu-iconic-building.jpg",
  buildingWide: "/brand/ssu-iconic-building-wide.webp",
  buildingSquare: "/brand/ssu-iconic-building-square.webp",
  campus: "/brand/ssu-campus.webp",
  founder: "/brand/founder-gurudev.webp",
  logo: "/brand/ssu-logo.png",
} as const;

export const ADDRESS = "Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006";

let memo: { at: number; value: Branding } | null = null;

async function load(): Promise<Branding> {
  if (memo && Date.now() - memo.at < 60_000) return memo.value;
  try {
    const { data } = await createAdminClient().from("platform_settings").select("key, value").in("key", ["tagline", "content_founder", "helpdesk", "session_limits", "download_default", "social_share"]);
    const get = (k: string) => data?.find((r) => r.key === k)?.value;
    const tagline = typeof get("tagline") === "string" && (get("tagline") as string).trim() ? (get("tagline") as string).trim() : DEFAULT_TAGLINE;
    const sl = (get("session_limits") ?? {}) as { idle_minutes?: number; max_sessions?: number };
    const limits = { idleMinutes: Math.max(MIN_IDLE_MINUTES, Number(sl.idle_minutes ?? DEFAULT_IDLE_MINUTES) || DEFAULT_IDLE_MINUTES), maxSessions: Number(sl.max_sessions ?? 3) || 3, downloadDefault: get("download_default") === true, socialShare: get("social_share") === true };
    const value: Branding = { tagline, limits, founder: (get("content_founder") as FounderContent | undefined) ?? null, helpdesk: (get("helpdesk") as Branding["helpdesk"] | undefined) ?? {} };
    memo = { at: Date.now(), value };
    return value;
  } catch {
    return { tagline: DEFAULT_TAGLINE, founder: null, helpdesk: {}, limits: { idleMinutes: DEFAULT_IDLE_MINUTES, maxSessions: 3, downloadDefault: false, socialShare: false } };
  }
}

/** Drop the process cache (after an admin edits settings). */
export function invalidateBrandingCache() {
  memo = null;
}

/** Per-request cached branding (with a 60 s process cache so public pages stay fast). */
export const getBranding = cache(load);

/** Drop the process cache after an admin edits branding settings. */
export function invalidateBranding() {
  memo = null;
}
