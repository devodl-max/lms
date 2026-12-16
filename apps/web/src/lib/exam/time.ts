/** Exam timing rules shared by server actions and pages. */
import { addMinutes, isAfter, isBefore, min as minDate } from "date-fns";

/** Students may enter the pre-exam checks this many minutes before `starts_at`. */
export const ENTER_BEFORE_MINUTES = 15;

/** `enabled`: the admin switch; an exam opens only when it is true (undefined = legacy callers, treated as enabled). */
export type ExamWindow = { starts_at: string; ends_at: string; duration_minutes: number; grace_minutes: number | null; enabled?: boolean | null };

export function examOpensAt(exam: ExamWindow) {
  return addMinutes(new Date(exam.starts_at), -ENTER_BEFORE_MINUTES);
}
export function examClosesAt(exam: ExamWindow) {
  return addMinutes(new Date(exam.ends_at), exam.grace_minutes ?? 0);
}

/** Can a student open the checks / room right now (ignores attempt status)? */
export function isEntryOpen(exam: ExamWindow, now = new Date()) {
  if (exam.enabled === false) return false;
  return !isBefore(now, examOpensAt(exam)) && !isAfter(now, examClosesAt(exam));
}

/** Has the exam started (the room may be entered, not just the checks)? */
export function hasStarted(exam: ExamWindow, now = new Date()) {
  return !isBefore(now, new Date(exam.starts_at));
}

/** When does this attempt end: min(started_at + duration, ends_at + grace). */
export function attemptEndsAt(exam: ExamWindow, startedAt: string | null | undefined) {
  const hardEnd = examClosesAt(exam);
  if (!startedAt) return hardEnd;
  return minDate([addMinutes(new Date(startedAt), exam.duration_minutes), hardEnd]);
}

/** Saves are accepted until the attempt end plus a small slack for the auto-submit round trip. */
export function canStillWrite(exam: ExamWindow, startedAt: string | null | undefined, now = new Date(), slackSeconds = 90) {
  return now.getTime() <= attemptEndsAt(exam, startedAt).getTime() + slackSeconds * 1000;
}

export type EntryState = "upcoming" | "open" | "closed" | "disabled";
export function entryState(exam: ExamWindow, now = new Date()): EntryState {
  if (exam.enabled === false && !isAfter(now, examClosesAt(exam))) return "disabled";
  if (isBefore(now, examOpensAt(exam))) return "upcoming";
  if (isAfter(now, examClosesAt(exam))) return "closed";
  return "open";
}

export function fmtDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h > 0 ? `${h}:` : "") + `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Registration window: explicit open/close when set, otherwise open until the first exam of the schedule starts. */
export function registrationState(schedule: { registration_open: string | null; registration_close: string | null }, firstExamStartsAt: string | null, now = new Date()): "upcoming" | "open" | "closed" {
  if (schedule.registration_open && now < new Date(schedule.registration_open)) return "upcoming";
  const close = schedule.registration_close ?? firstExamStartsAt;
  if (close && now > new Date(close)) return "closed";
  return "open";
}
