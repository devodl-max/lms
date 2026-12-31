import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, formatDistanceToNow, isValid, startOfDay } from "date-fns";
import { tz } from "@date-fns/tz";

/** The university runs on India time. Dates are always shown in IST, whatever timezone the server or browser is in. */
export const APP_TZ = "Asia/Kolkata";
const inApp = tz(APP_TZ);

/** First name for greetings, skipping titles: "Dr. Priyanka Rath" -> "Priyanka". */
export function firstName(full: string | null | undefined, fallback = ""): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  const rest = parts.filter((w, i) => !(i < parts.length - 1 && /^(dr|prof|mr|mrs|ms|miss|shri|smt|sri|er)\.?$/i.test(w)));
  return rest[0] ?? fallback;
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function fmtDate(d?: string | Date | null, pattern = "d MMM yyyy") {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return isValid(date) ? format(date, pattern, { in: inApp }) : "—";
}
export function fmtDateTime(d?: string | Date | null) {
  return fmtDate(d, "d MMM yyyy, h:mm a");
}
export function fmtTime(d?: string | Date | null) {
  return fmtDate(d, "h:mm a");
}
/** Start of the IST calendar day containing `d`, as a real instant. */
export function startOfIstDay(d: Date = new Date()): Date {
  return new Date(startOfDay(d, { in: inApp }).getTime());
}
/** "YYYY-MM-DD" of the IST calendar day — for comparing days without timezone surprises. */
export function istDayKey(d: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(typeof d === "string" ? new Date(d) : d);
}
export function fromNow(d?: string | Date | null) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return isValid(date) ? formatDistanceToNow(date, { addSuffix: true }) : "";
}
export function inr(n?: number | string | null) {
  const v = Number(n ?? 0);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v);
}
export function pct(n?: number | null, digits = 0) {
  return `${Number(n ?? 0).toFixed(digits)}%`;
}
export function initials(name?: string | null) {
  return (name ?? "?").split(" ").filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("") || "?";
}
export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
export function titleCase(s?: string | null) {
  return (s ?? "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
/** Content naming convention: Unit-Topic-Sequence e.g. "U1-Introduction to Marketing-01" */
export const CONTENT_NAME_RE = /^U\d{1,2}-[^-]{2,80}-\d{2}$/;
export function validContentName(title: string) {
  return CONTENT_NAME_RE.test(title.trim());
}
export function statusColor(status?: string | null) {
  const s = (status ?? "").toUpperCase();
  if (["ACTIVE", "PROMOTED", "ENROLLED", "PASS", "PAID", "ACCEPTED", "COMPLETED", "GRADUATED", "ALUMNI", "VERIFIED", "SHORTLISTED", "FEE_PAID", "DEGREE_ELIGIBLE", "RESOLVED", "CAPTURED", "DONE", "APPROVED", "EVALUATED", "LOW"].includes(s)) return "bg-green/10 text-green border-green/30";
  if (["BACKLOG", "FAIL", "REJECTED", "OVERDUE", "TERMINATED", "SUSPENDED", "WITHDRAWN", "FAILED", "HIGH", "HIGH RISK"].includes(s)) return "bg-destructive/10 text-destructive border-destructive/30";
  if (["PENDING", "DUE", "APPLICANT", "DRAFT", "TODO", "ON_HOLD", "IN_EVALUATION", "CHANGES_REQUESTED", "SCHEDULED", "OPEN", "REUPLOAD_REQUESTED", "IN_PROGRESS", "ASSIGNED", "REQUESTED", "MEDIUM", "MEDIUM RISK"].includes(s)) return "bg-gold/15 text-ink border-gold/40";
  return "bg-muted text-muted-foreground border-border";
}
export const ROLE_HOME: Record<string, string> = {
  super_admin: "/admin",
  admin: "/admin",
  faculty: "/faculty",
  mentor: "/mentor",
  evaluator: "/evaluator",
  proctor: "/proctor",
  helpdesk: "/helpdesk",
  student: "/student",
  applicant: process.env.NEXT_PUBLIC_ADMISSIONS_ENABLED === "true" ? "/apply/status" : "/me/profile",
};
export const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super Admin", admin: "Admin (OL Cell)", faculty: "Faculty", mentor: "Mentor", evaluator: "Evaluator", proctor: "Proctor", helpdesk: "Helpdesk", student: "Student", applicant: "Applicant",
};
/**
 * Sanitises free-text search before it is interpolated into a PostgREST `.or()` / `ilike` filter:
 * commas, parentheses and wildcards would otherwise change the filter's structure.
 */
export function safeSearch(input: string | null | undefined, max = 80) {
  return (input ?? "").replace(/[,()%*\\:"]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
