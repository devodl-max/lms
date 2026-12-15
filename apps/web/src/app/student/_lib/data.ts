import "server-only";
import { cache } from "react";
import { createClient, createAdminClient, type SessionUser } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import type { Database, Tables } from "@/lib/db/types";
import { getBranding } from "@/lib/branding";

export type StudentStatus = Database["public"]["Enums"]["student_status"];

/** Statuses in which the workspace is read-only (alumni access). */
export const READ_ONLY_STATUSES: StudentStatus[] = ["GRADUATED", "ALUMNI", "SUSPENDED", "WITHDRAWN"];

export type StudentContext = {
  user: SessionUser;
  enrolment: (Tables<"enrolments"> & { program: Tables<"programs"> | null; batch: Tables<"batches"> | null }) | null;
  semester: (Tables<"batch_semesters"> & { number: number; credits_required: number }) | null;
  readOnly: boolean;
};

/** Signed-in student + latest enrolment, program, batch and current batch-semester. Cached per request. */
export const getStudentContext = cache(async (): Promise<StudentContext> => {
  const user = await requireRole("student");
  const supabase = await createClient();
  // Two round trips (was three): enrolment with programme and batch embedded, then the current batch-semester.
  const { data: row } = await supabase
    .from("enrolments")
    .select("*, program:programs(*), batch:batches(*)")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) return { user, enrolment: null, semester: null, readOnly: false };
  const { program, batch, ...enr } = row as typeof row & { program: Tables<"programs"> | null; batch: Tables<"batches"> | null };
  const { data: bsRow } = await supabase
    .from("batch_semesters")
    .select("*, semesters!inner(id, number, credits_required)")
    .eq("batch_id", enr.batch_id)
    .eq("semesters.number", enr.current_semester)
    .maybeSingle();
  let semester: StudentContext["semester"] = null;
  if (bsRow) {
    const { semesters: sem, ...bs } = bsRow as typeof bsRow & { semesters: { id: string; number: number; credits_required: number } };
    semester = { ...(bs as Tables<"batch_semesters">), number: sem.number, credits_required: sem.credits_required };
  }
  return {
    user,
    enrolment: { ...enr, program: program ?? null, batch: batch ?? null },
    semester,
    readOnly: READ_ONLY_STATUSES.includes(enr.status),
  };
});

/** Service-role client or null when the secret is not configured (features degrade gracefully). */
export function tryAdmin() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

/**
 * Notification (best effort). Goes through the unified `notifyUser` service (dashboard + email/SMS per template);
 * falls back to a direct `notifications` insert with the service role, since students cannot insert under RLS.
 */
export async function notify(userIds: string | string[], n: { type: string; title: string; body?: string; link?: string; payload?: Record<string, unknown>; template?: boolean }) {
  const ids = Array.from(new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean)));
  if (!ids.length) return;
  // Templated keys (seeded in notification_templates) go through the unified service so email/SMS fan out too.
  if (n.template) {
    try {
      const { notifyUsers } = await import("@/lib/notify");
      await notifyUsers(ids, { templateKey: n.type, link: n.link, vars: n.payload as never });
      return;
    } catch {
      /* fall through to direct insert */
    }
  }
  const admin = tryAdmin();
  if (!admin) return;
  try {
    await admin.from("notifications").insert(ids.map((user_id) => ({ user_id, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null, payload: (n.payload ?? {}) as never })));
  } catch {
    /* notifications are best effort */
  }
}

/** Admin user ids (for escalations such as re-evaluation requests). */
export async function adminUserIds(): Promise<string[]> {
  const admin = tryAdmin();
  if (!admin) return [];
  const { data } = await admin.from("profiles").select("id").overlaps("roles", ["admin", "super_admin"]).eq("is_active", true).limit(20);
  return (data ?? []).map((p) => p.id);
}

/** Faculty ids teaching a subject (batch-specific first, then program-wide). */
export async function subjectFacultyIds(subjectId: string, batchId?: string | null): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("subject_faculty").select("faculty_id, batch_id").eq("subject_id", subjectId);
  const rows = data ?? [];
  const specific = rows.filter((r) => batchId && r.batch_id === batchId).map((r) => r.faculty_id);
  return Array.from(new Set(specific.length ? specific : rows.map((r) => r.faculty_id)));
}

/* ---------------- Adapters & PDF (written concurrently; loaded defensively) ---------------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyAdapters = Record<string, any>;

/** `adapters` from @ssu/adapters, or null when the package is not ready yet. */
export async function loadAdapters(): Promise<AnyAdapters | null> {
  try {
    const mod = (await import("@ssu/adapters")) as unknown as { adapters?: AnyAdapters };
    return mod.adapters ?? null;
  } catch {
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPdf = Record<string, (...args: any[]) => Promise<Uint8Array>>;

/** `pdf` from @ssu/pdf, or null when the package is not ready yet. */
export async function loadPdf(): Promise<AnyPdf | null> {
  try {
    const mod = (await import("@/lib/pdf-branded")) as unknown as { pdf?: AnyPdf };
    return mod.pdf ?? null;
  } catch {
    return null;
  }
}

/** Minimal branded PDF built with pdf-lib — used when @ssu/pdf is unavailable. */
export async function simplePdf(title: string, lines: string[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  const maroon = rgb(0.604, 0.231, 0.18);
  page.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: maroon });
  page.drawText("Sri Sri University - Online & Distance Learning", { x: 40, y: 805, size: 14, font: bold, color: rgb(1, 1, 1) });
  page.drawText((await getBranding()).tagline, { x: 40, y: 789, size: 9, font, color: rgb(0.97, 0.87, 0.7) });
  page.drawText(title, { x: 40, y: 740, size: 20, font: bold, color: maroon });
  let y = 705;
  for (const line of lines) {
    if (y < 60) {
      page = doc.addPage([595, 842]);
      y = 780;
    }
    page.drawText(line.slice(0, 110), { x: 40, y, size: 11, font, color: rgb(0.16, 0.1, 0.08) });
    y -= 18;
  }
  page.drawText(`Generated ${new Date().toISOString()} - computer generated, no signature required.`, { x: 40, y: 30, size: 8, font, color: rgb(0.5, 0.42, 0.38) });
  return doc.save();
}

/** Convert an unknown Json value to a typed record safely. */
export function asRecord<T extends object>(v: unknown, fallback: T): T {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as T) : fallback;
}
export function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
