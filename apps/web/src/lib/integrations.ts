import "server-only";
import type { AdapterMap } from "@ssu/adapters";

/**
 * Optional access to `@ssu/adapters`. The package is imported dynamically so that a broken or missing adapter
 * build never takes down a route handler or job - callers fall back to their built-in mock behaviour when
 * `loadAdapters()` returns null or a given adapter is absent. Types come straight from the package.
 */
export type AdaptersLike = Partial<AdapterMap>;
export type EmailLike = AdapterMap["email"];
export type SmsLike = AdapterMap["sms"];
export type PaymentLike = AdapterMap["payment"];
export type MeetingsLike = AdapterMap["meetings"];

let cached: AdaptersLike | null | undefined;

export async function loadAdapters(): Promise<AdaptersLike | null> {
  if (cached !== undefined) return cached;
  try {
    const mod = await import("@ssu/adapters");
    const a = (mod as { adapters?: AdaptersLike }).adapters ?? null;
    cached = a && typeof a === "object" ? a : null;
  } catch (e) {
    console.warn("[integrations] @ssu/adapters unavailable, using built-in mocks:", e instanceof Error ? e.message : e);
    cached = null;
  }
  return cached;
}

export function hasFn(obj: unknown, name: string): boolean {
  return !!obj && typeof (obj as Record<string, unknown>)[name] === "function";
}
