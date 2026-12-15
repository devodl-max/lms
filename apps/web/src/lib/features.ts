/**
 * Feature switches. Safe to import from server and client components (NEXT_PUBLIC_ values are inlined at build time).
 *
 * ADMISSIONS: the public application / admission module (/apply, /applicant, /pay, /admin/admissions) is archived
 * while admissions run on the University's separate admissions portal. Learner accounts (login ID = email + password)
 * are created there and pushed to this LMS through POST /api/v1/students/import (or the admin CSV import).
 * Set NEXT_PUBLIC_ADMISSIONS_ENABLED=true to bring the module back.
 */
export const ADMISSIONS_ENABLED = process.env.NEXT_PUBLIC_ADMISSIONS_ENABLED === "true";

export function admissionsEnabled(): boolean {
  return ADMISSIONS_ENABLED;
}

/** The external admissions portal, if configured (NEXT_PUBLIC_ADMISSIONS_PORTAL_URL). "Apply" buttons point there. */
export const ADMISSIONS_PORTAL_URL = (process.env.NEXT_PUBLIC_ADMISSIONS_PORTAL_URL ?? "").trim();

/** Where an "Apply" call-to-action should go, or null to hide it. */
export function applyHref(programCode?: string): string | null {
  if (ADMISSIONS_ENABLED) return programCode ? `/apply/${programCode}` : "/apply";
  return ADMISSIONS_PORTAL_URL || null;
}
