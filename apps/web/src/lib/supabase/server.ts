import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Database } from "@/lib/db/types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/** Per-request client that respects RLS for the signed-in user (Server Components, Server Actions, Route Handlers). */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet: { name: string; value: string; options?: Record<string, unknown> }[]) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2]));
        } catch {
          // Called from a Server Component: the proxy refreshes sessions, so this is safe to ignore.
        }
      },
    },
  });
}

/** Service-role client: bypasses RLS. Server-only. Use for admin/system operations after checking the caller's role. */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createSupabaseClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type SessionUser = {
  id: string;
  email: string | null;
  roles: Database["public"]["Enums"]["user_role"][];
  full_name: string;
  photo_url: string | null;
  mfa_enrolled: boolean;
  low_bandwidth: boolean;
};

/** Cached per request: the auth user + profile, or null. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  // The proxy already validated this session with Supabase Auth (getUser) on this request. Here the JWT signature is
  // verified locally against the project's cached signing keys (getClaims) — no extra round trip to Auth per page.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as { sub?: string; email?: string; user_metadata?: { full_name?: string } } | undefined;
  const user = claims?.sub ? { id: claims.sub, email: claims.email ?? null, user_metadata: claims.user_metadata ?? {} } : null;
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, roles, full_name, photo_url, mfa_enrolled, low_bandwidth")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile) {
    return { id: user.id, email: user.email ?? null, roles: ["applicant"], full_name: user.user_metadata?.full_name ?? "", photo_url: null, mfa_enrolled: false, low_bandwidth: false };
  }
  return { ...profile, email: profile.email ?? user.email ?? null } as SessionUser;
});
