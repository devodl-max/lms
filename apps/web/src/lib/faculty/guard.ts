import "server-only";
import { cache } from "react";
import { requireRole } from "@/lib/auth";
import { createClient, getSessionUser } from "@/lib/supabase/server";

/** Faculty-only guard (super_admin passes). */
export const requireFaculty = () => requireRole("faculty");

export type MySubject = {
  sfId: string;
  batch_id: string | null;
  subject: {
    id: string;
    code: string;
    name: string;
    credits: number;
    type: string;
    image_url: string | null;
    program_id: string;
    semester_id: string;
    program: { code: string; name: string } | null;
    semester: { number: number } | null;
  };
  batch: { id: string; intake_label: string; status: string } | null;
};

/** Subjects assigned to the signed-in faculty via subject_faculty (cached per request). */
export const mySubjects = cache(async (): Promise<MySubject[]> => {
  const user = await requireFaculty();
  const supabase = await createClient();
  const { data } = await supabase
    .from("subject_faculty")
    .select("id, batch_id, subject:subjects(id, code, name, credits, type, image_url, program_id, semester_id, program:programs(code, name), semester:semesters(number)), batch:batches(id, intake_label, status)")
    .eq("faculty_id", user.id)
    .order("created_at");
  return (data ?? [])
    .filter((r) => r.subject)
    .map((r) => ({ sfId: r.id, batch_id: r.batch_id, subject: r.subject as MySubject["subject"], batch: r.batch as MySubject["batch"] }));
});

/** Distinct subject rows (a subject may be assigned for several batches). */
export const myDistinctSubjects = cache(async () => {
  const rows = await mySubjects();
  const seen = new Map<string, MySubject["subject"]>();
  rows.forEach((r) => { if (!seen.has(r.subject.id)) seen.set(r.subject.id, r.subject); });
  return [...seen.values()];
});

export const mySubjectIds = cache(async () => (await myDistinctSubjects()).map((s) => s.id));

/** Throws if the subject is not assigned to the current faculty (RLS also blocks writes, this gives a clearer error). */
export async function assertSubject(subjectId: string) {
  const ids = await mySubjectIds();
  if (!ids.includes(subjectId)) throw new Error("You are not assigned to this subject");
}

/**
 * Content authoring (chapters, text, videos, quizzes, question bank, live classes) is shared by faculty and the OL Cell.
 * Admins (admin / super_admin) may author any subject; faculty only the subjects assigned to them.
 */
export const requireContentAuthor = () => requireRole(["faculty", "admin"]);

export async function isContentAdmin(): Promise<boolean> {
  const user = await getSessionUser();
  return !!user?.roles.some((r) => r === "admin" || r === "super_admin");
}

export async function assertSubjectAuthor(subjectId: string) {
  if (await isContentAdmin()) return;
  await assertSubject(subjectId);
}

/** Student ids for a subject (enrolments of the subject's program, restricted to assigned batches when set). */
export const subjectStudentIds = cache(async (subjectId: string, batchId?: string | null): Promise<string[]> => {
  const rows = (await mySubjects()).filter((r) => r.subject.id === subjectId);
  if (rows.length === 0) return [];
  const supabase = await createClient();
  const programId = rows[0].subject.program_id;
  const batchIds = batchId ? [batchId] : rows.map((r) => r.batch_id).filter((b): b is string => !!b);
  let q = supabase.from("enrolments").select("student_id").eq("program_id", programId).not("status", "in", "(WITHDRAWN,SUSPENDED)").limit(2000);
  if (batchIds.length) q = q.in("batch_id", batchIds);
  const { data } = await q;
  return [...new Set((data ?? []).map((e) => e.student_id))];
});

/** Chapter ids (with module/subject) for a subject. */
export async function subjectChapterIds(subjectId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("chapters").select("id, module:modules!inner(subject_id)").eq("module.subject_id", subjectId);
  return (data ?? []).map((c) => c.id);
}

/** Resolve a chapter's subject id (for RLS-safe checks on chapter-scoped rows). */
export async function chapterSubjectId(chapterId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("chapters").select("module:modules(subject_id)").eq("id", chapterId).maybeSingle();
  return data?.module?.subject_id ?? null;
}

export async function platformSetting<T>(key: string, fallback: T): Promise<T> {
  const supabase = await createClient();
  const { data } = await supabase.from("platform_settings").select("value").eq("key", key).maybeSingle();
  return (data?.value as T) ?? fallback;
}

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
export const fail = (error: string): ActionResult<never> => ({ ok: false, error });
export function okay<T>(data?: T): ActionResult<T> { return { ok: true, data }; }
