import "server-only";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

/** Admin context: enforces role, returns service-role client (bypasses RLS). */
export async function adminCtx() {
  const user = await requireRole(["admin", "super_admin"]);
  const db = createAdminClient();
  return { user, db };
}

export type SP = Record<string, string | string[] | undefined>;

/** Reads a single string search param. */
export function sp(params: SP, key: string, fallback = ""): string {
  const v = params[key];
  return (Array.isArray(v) ? v[0] : v) ?? fallback;
}

export const PAGE_SIZE = 25;

/** Pagination helpers for `?page=` lists. */
export function paging(params: SP, size = PAGE_SIZE) {
  const page = Math.max(1, Number(sp(params, "page", "1")) || 1);
  const from = (page - 1) * size;
  return { page, size, from, to: from + size - 1 };
}

/** Build a query string, dropping empty values. */
export function qs(params: Record<string, string | number | undefined | null>) {
  const u = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== "") u.set(k, String(v));
  });
  const s = u.toString();
  return s ? `?${s}` : "";
}

/** Simple action result type used by client-invoked server actions. */
export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}
export function ok<T>(data?: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

/** Random password for admin-created auth users. */
export function randomPassword(len = 14) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/** Invoice / receipt number generators (unique, human-readable). */

export type FeeInstalment = { no: number; label: string; amount: number; due_days: number };
export type FeeStructure = { currency: string; total: number; instalments: FeeInstalment[] };

/** Normalise the programs.fee_structure JSON into a typed shape. */
export function parseFeeStructure(raw: unknown): FeeStructure {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const inst = Array.isArray(o.instalments) ? (o.instalments as Record<string, unknown>[]) : [];
  const instalments = inst.map((i, idx) => ({
    no: Number(i.no ?? idx + 1),
    label: String(i.label ?? `Instalment ${idx + 1}`),
    amount: Number(i.amount ?? 0),
    due_days: Number(i.due_days ?? 15),
  }));
  const total = Number(o.total ?? instalments.reduce((s, i) => s + i.amount, 0));
  return { currency: String(o.currency ?? "INR"), total, instalments };
}

/** Loads the adapters bundle if it exists (another package may still be a stub). */
export async function loadAdapters(): Promise<Record<string, unknown> | null> {
  try {
    const mod = (await import("@ssu/adapters")) as unknown as { adapters?: Record<string, unknown> };
    return mod.adapters ?? null;
  } catch {
    return null;
  }
}

export function csvEscape(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return [headers.map(csvEscape).join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");
}

/** Pulls a display name out of an applicant JSON blob. */
export function applicantName(applicant: unknown): string {
  const a = (applicant ?? {}) as Record<string, unknown>;
  return String(a.full_name ?? a.name ?? [a.first_name, a.last_name].filter(Boolean).join(" ") ?? "").trim() || "Unnamed applicant";
}
