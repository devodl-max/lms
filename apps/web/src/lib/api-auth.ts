import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * API-key authentication for /api/v1/* (external systems: ERP, exam cell, proctoring/turnitin vendors).
 *
 * Header:  Authorization: Bearer ssu_<prefix>_<secret>
 * Storage: api_keys.key_hash = sha256(full key) hex, api_keys.prefix = first 12 chars (lookup), api_keys.scopes = text[].
 * Scopes:  erp:read, erp:write, exam:read, exam:write, proctoring:webhook, turnitin:webhook, payment:webhook, admin:*
 */

export type ApiScope = "erp:read" | "erp:write" | "exam:read" | "exam:write" | "proctoring:webhook" | "turnitin:webhook" | "payment:webhook" | "admin:*";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string = "error",
    public details?: unknown,
  ) {
    super(message);
  }
}

export interface ApiKeyContext {
  keyId: string;
  name: string;
  scopes: string[];
  admin: ReturnType<typeof createAdminClient>;
}

export const API_KEY_PREFIX_LEN = 12;

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Generate a new key + the row fields to store (used by scripts/create-api-key.mjs and the admin console). */
export function generateApiKey(): { key: string; prefix: string; key_hash: string } {
  const bytes = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(24)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const key = `ssu_${bytes}`;
  return { key, prefix: key.slice(0, API_KEY_PREFIX_LEN), key_hash: hashApiKey(key) };
}

function scopeSatisfied(granted: string[], wanted: string): boolean {
  if (granted.includes("admin:*") || granted.includes(wanted)) return true;
  const [res] = wanted.split(":");
  return granted.includes(`${res}:*`);
}

/**
 * Validate the bearer API key and required scope(s). Throws `ApiError` (401/403) - use inside `apiHandler`.
 * Passing an array of scopes means "any of".
 */
export async function requireApiKey(request: Request, scope: ApiScope | ApiScope[] | string | string[]): Promise<ApiKeyContext> {
  const auth = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  const key = m?.[1]?.trim() ?? request.headers.get("x-api-key")?.trim() ?? "";
  if (!key) throw new ApiError(401, "Missing API key. Send `Authorization: Bearer <key>`.", "unauthenticated");
  const admin = createAdminClient();
  const prefix = key.slice(0, API_KEY_PREFIX_LEN);
  const { data: rows } = await admin.from("api_keys").select("id, name, key_hash, scopes, active").eq("prefix", prefix).eq("active", true).limit(5);
  const hash = hashApiKey(key);
  const row = (rows ?? []).find((r) => r.key_hash.length === hash.length && timingSafeEqual(Buffer.from(r.key_hash), Buffer.from(hash)));
  if (!row) throw new ApiError(401, "Invalid or inactive API key.", "unauthenticated");
  const wanted = Array.isArray(scope) ? scope : [scope];
  if (!wanted.some((s) => scopeSatisfied(row.scopes, s))) {
    throw new ApiError(403, `API key lacks scope ${wanted.join(" | ")}.`, "forbidden", { scopes: row.scopes });
  }
  // best-effort usage stamp
  void admin.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", row.id).then(() => undefined, () => undefined);
  return { keyId: row.id, name: row.name, scopes: row.scopes, admin };
}

export function apiJson<T>(data: T, init?: ResponseInit & { status?: number }) {
  return NextResponse.json(data, { ...init, headers: { "cache-control": "no-store", ...(init?.headers ?? {}) } });
}

export function apiError(status: number, message: string, code = "error", details?: unknown) {
  return apiJson({ error: { code, message, ...(details !== undefined ? { details } : {}) } }, { status });
}

/** Wrap a route handler: converts ApiError / unexpected errors into JSON error responses. */
export function apiHandler<Ctx = unknown>(fn: (request: Request, ctx: Ctx) => Promise<Response>) {
  return async (request: Request, ctx: Ctx): Promise<Response> => {
    try {
      return await fn(request, ctx);
    } catch (e) {
      if (e instanceof ApiError) return apiError(e.status, e.message, e.code, e.details);
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[api]", request.method, new URL(request.url).pathname, msg);
      return apiError(500, "Internal error", "internal", process.env.NODE_ENV === "production" ? undefined : msg);
    }
  };
}

/** `?page=1&limit=25` -> range for supabase `.range(from, to)`. */
export function pagination(url: URL, defaults: { limit?: number; max?: number } = {}) {
  const limit = Math.min(Math.max(1, Number(url.searchParams.get("limit") ?? defaults.limit ?? 25) || 25), defaults.max ?? 200);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  return { page, limit, from: (page - 1) * limit, to: page * limit - 1 };
}

export function paged<T>(items: T[], total: number | null, p: { page: number; limit: number }) {
  return { data: items, page: p.page, limit: p.limit, total: total ?? items.length, pages: total ? Math.ceil(total / p.limit) : 1 };
}

export async function readJson<T = unknown>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiError(400, "Body must be valid JSON.", "bad_request");
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
