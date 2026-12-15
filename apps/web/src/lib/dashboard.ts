/** Pure helpers behind the student dashboard's "Today" panel (unit-tested in src/lib/dashboard.test.ts). */

import { istDayKey } from "./utils";

const DAY = 86_400_000;

export type SemesterWeek = { week: number; weeks: number; pct: number; daysLeft: number; phase: "before" | "running" | "ended" };

/** Week n of N for a semester; clamps before the start and after the end. */
export function semesterWeek(start: string | null | undefined, end: string | null | undefined, now = new Date()): SemesterWeek | null {
  if (!start || !end) return null;
  const s = new Date(start).getTime(), e = new Date(end).getTime() + DAY - 1, n = now.getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
  const weeks = Math.max(1, Math.ceil((e - s) / (7 * DAY)));
  if (n < s) return { week: 0, weeks, pct: 0, daysLeft: Math.ceil((e - s) / DAY), phase: "before" };
  if (n > e) return { week: weeks, weeks, pct: 100, daysLeft: 0, phase: "ended" };
  return { week: Math.min(weeks, Math.floor((n - s) / (7 * DAY)) + 1), weeks, pct: Math.round(((n - s) / (e - s)) * 100), daysLeft: Math.ceil((e - n) / DAY), phase: "running" };
}

type Timed = { starts_at: string; ends_at: string; status?: string | null };

/** The class to show first: one in progress, else the next to start. Cancelled/finished classes are skipped. */
export function nextClass<T extends Timed>(sessions: T[], now = new Date()): T | null {
  const n = now.getTime();
  const live = sessions
    .filter((s) => s.status !== "cancelled" && new Date(s.ends_at).getTime() > n)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return live[0] ?? null;
}

/** Same IST calendar day (the server may run in UTC). */
export function isSameDay(iso: string, now = new Date()) {
  return istDayKey(iso) === istDayKey(now);
}

export type DueItem = { id: string; kind: "assignment" | "quiz"; title: string; href: string; due_at: string | null; subject?: string };

/** Overdue first (oldest first), then by due date, then undated items (quizzes) last. */
export function sortDue(items: DueItem[], now = new Date()) {
  const n = now.getTime();
  const rank = (i: DueItem) => (!i.due_at ? 2 : new Date(i.due_at).getTime() < n ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || (a.due_at ?? "").localeCompare(b.due_at ?? "") || a.title.localeCompare(b.title));
}

export function overdueCount(items: DueItem[], now = new Date()) {
  return items.filter((i) => i.due_at && new Date(i.due_at).getTime() < now.getTime()).length;
}
