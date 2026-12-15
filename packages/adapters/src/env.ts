/** Shared helpers for resolving ADAPTER_* env vars and real-adapter credentials. */

export function adapterName<T extends string>(envKey: string, allowed: readonly T[], fallback: T): T {
  const raw = (process.env[envKey] ?? "").trim().toLowerCase();
  if (!raw) return fallback;
  if ((allowed as readonly string[]).includes(raw)) return raw as T;
  console.warn(`[adapters] ${envKey}="${raw}" is not one of ${allowed.join("|")}; falling back to "${fallback}"`);
  return fallback;
}

export function requireEnv(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`[adapters] Missing required env var ${key}`);
  return v;
}

export function optionalEnv(key: string, fallback = ""): string {
  return process.env[key] ?? fallback;
}

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** fetch wrapper that throws a readable error on non-2xx and parses JSON. */
export async function fetchJson<T = unknown>(url: string, init: RequestInit & { label?: string } = {}): Promise<T> {
  const { label, ...rest } = init;
  const res = await fetch(url, rest);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`[adapters] ${label ?? "request"} failed: ${res.status} ${res.statusText} ${text.slice(0, 500)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

/** Small deterministic hash (FNV-1a 32-bit) for mock score derivation. */
export function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function mockId(prefix: string): string {
  return `${prefix}_mock_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}
