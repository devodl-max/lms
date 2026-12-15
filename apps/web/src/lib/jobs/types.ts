/**
 * Runtime-neutral job primitives.
 *
 * These files are shared verbatim between the Next.js app (`apps/web/src/lib/jobs`) and the
 * Supabase Edge Functions (`supabase/functions/_shared/jobs`, synced by `scripts/deploy-functions.mjs`).
 * Rules: no `process`, no `Buffer`, no `node:*` imports - only `fetch`, `globalThis.crypto` and supabase-js.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Service-role client. Left untyped so the same code compiles under Deno (jsr) and Node. */
export type JobDb = SupabaseClient;

export type EnvReader = (key: string) => string | undefined;

export interface AttendanceReportRow {
  email: string;
  name?: string;
  joinedAt: string;
  leftAt: string;
  durationMinutes: number;
}

/** Optional integrations a runtime can plug in (the Next.js cron passes `@ssu/adapters`; Edge uses built-ins). */
export interface JobHooks {
  createMeeting?: (input: {
    sessionId: string;
    subject: string;
    startsAt: string;
    endsAt: string;
    coOrganizerEmail?: string;
  }) => Promise<{ meetingId: string; joinUrl: string }>;
  getAttendanceReport?: (meetingId: string) => Promise<AttendanceReportRow[]>;
  getRecording?: (meetingId: string) => Promise<{ url?: string }>;
  /** Deliver a rendered message over a channel. Omit to use the mock (activity_logs only). */
  send?: (msg: { channel: "email" | "sms"; to: string; subject: string; body: string }) => Promise<void>;
}

export interface JobContext {
  db: JobDb;
  env: EnvReader;
  now?: Date;
  hooks?: JobHooks;
  /** Who triggered the job ("edge", "vercel-cron", "admin:<uuid>") - written to activity_logs. */
  actor?: string;
  /** The Next.js app sends its own richer welcome via completeEnrolment(); the Edge copy sends this basic one. */
  skipWelcome?: boolean;
}

export interface JobResult {
  job: string;
  ok: boolean;
  ms: number;
  summary: Record<string, unknown>;
  errors?: string[];
}

export const ACTIVE_STUDENT_STATUSES = ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"] as const;

export function nowOf(ctx: JobContext): Date {
  return ctx.now ?? new Date();
}

export function addMs(d: Date, ms: number): Date {
  return new Date(d.getTime() + ms);
}

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** Format a timestamp for Indian users (Asia/Kolkata). */
export function fmtIST(iso: string | Date, opts: Intl.DateTimeFormatOptions = {}): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    ...opts,
  }).format(d);
}

/** Best-effort system audit row. Never throws. */
export async function logSystem(ctx: JobContext, action: string, entityType?: string, entityId?: string, meta: Record<string, unknown> = {}) {
  try {
    await ctx.db.from("activity_logs").insert({
      user_id: null,
      role: "system",
      action,
      entity_type: entityType ?? null,
      entity_id: entityId ?? null,
      meta: { actor: ctx.actor ?? "system", ...meta },
      ip: "0.0.0.0",
      user_agent: "ssu-jobs",
    });
  } catch {
    /* audit must not break a job */
  }
}

export function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** Wrap a job body with timing + error capture. */
export async function runTimed(job: string, fn: () => Promise<Record<string, unknown>>): Promise<JobResult> {
  const started = Date.now();
  try {
    const summary = await fn();
    return { job, ok: true, ms: Date.now() - started, summary };
  } catch (e) {
    return { job, ok: false, ms: Date.now() - started, summary: {}, errors: [errMsg(e)] };
  }
}

/** HMAC-SHA256 hex using WebCrypto (works in Node 20+ and Deno). */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256Hex(message: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function randomId(prefix = ""): string {
  const u = globalThis.crypto.randomUUID();
  return prefix ? `${prefix}_${u.replace(/-/g, "").slice(0, 16)}` : u;
}

/** Chunk an array (for batched inserts). */
export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
