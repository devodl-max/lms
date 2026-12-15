"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/db/types";
import { finalizeAttempt } from "@/lib/exam/attempt-server";
import { ensureProctoringSession } from "@/lib/exam/helpers";
import { summariseFlags } from "@/lib/exam/proctoring";
import { attemptEndsAt, examClosesAt, examOpensAt } from "@/lib/exam/time";
import { attemptCode, parseFlags, type AttemptFlag, type FlagSeverity, type ProctorNote } from "@/lib/exam/types";
import { notifyUser } from "@/lib/notify";

export type LiveSession = {
  attemptId: string;
  code: string;
  subject: string;
  subjectCode: string;
  examName: string;
  startedAt: string;
  endsAt: string;
  lastSavedAt: string | null;
  flagCount: number;
  bySeverity: Record<FlagSeverity, number>;
  riskScore: number;
  recommendation: string;
  lastFlag: AttemptFlag | null;
  faceMatch: number | null;
  photoUrl: string | null;
  tabSwitches: number;
};

/** Attempts currently in progress for exams happening now (polled by the live grid). */
export async function getLiveSessions(): Promise<{ ok: true; sessions: LiveSession[]; serverNow: string; examsNow: number } | { ok: false; error: string }> {
  await requireRole("proctor");
  const admin = createAdminClient();
  const now = new Date();
  const { data: exams } = await admin.from("exams").select("id, starts_at, ends_at, duration_minutes, grace_minutes, subjects(code, name), exam_schedules(name)").lte("starts_at", new Date(now.getTime() + 15 * 60_000).toISOString()).gte("ends_at", new Date(now.getTime() - 6 * 3_600_000).toISOString());
  const live = (exams ?? []).filter((e) => now >= examOpensAt(e) && now <= examClosesAt(e));
  if (!live.length) return { ok: true, sessions: [], serverNow: now.toISOString(), examsNow: 0 };
  const byExam = new Map(live.map((e) => [e.id, e]));
  const { data: attempts } = await admin.from("exam_attempts").select("id, exam_id, started_at, last_saved_at, flags, identity_check").eq("status", "in_progress").in("exam_id", live.map((e) => e.id)).order("started_at");
  const sessions: LiveSession[] = [];
  for (const a of attempts ?? []) {
    const e = byExam.get(a.exam_id)!;
    const flags = parseFlags(a.flags);
    const s = summariseFlags(flags);
    const idc = (a.identity_check ?? {}) as { face_match_score?: number; photo_ref?: string };
    let photoUrl: string | null = null;
    if (idc.photo_ref) {
      const { data } = await admin.storage.from("exam-media").createSignedUrl(idc.photo_ref.replace(/^exam-media\//, ""), 600);
      photoUrl = data?.signedUrl ?? null;
    }
    const sorted = flags.slice().sort((x, y) => (Date.parse(y.at ?? "") || 0) - (Date.parse(x.at ?? "") || 0));
    sessions.push({
      attemptId: a.id,
      code: attemptCode(a.id),
      subject: (e.subjects as { name: string } | null)?.name ?? "Exam",
      subjectCode: (e.subjects as { code: string } | null)?.code ?? "",
      examName: (e.exam_schedules as { name: string } | null)?.name ?? "",
      startedAt: a.started_at ?? now.toISOString(),
      endsAt: attemptEndsAt(e, a.started_at).toISOString(),
      lastSavedAt: a.last_saved_at,
      flagCount: flags.length,
      bySeverity: s.bySeverity,
      riskScore: s.riskScore,
      recommendation: s.recommendation,
      lastFlag: sorted[0] ?? null,
      faceMatch: typeof idc.face_match_score === "number" ? idc.face_match_score : null,
      photoUrl,
      tabSwitches: flags.filter((f) => f.type === "tab_switch" || f.type === "fullscreen_exit").length,
    });
  }
  sessions.sort((x, y) => y.riskScore - x.riskScore);
  return { ok: true, sessions, serverNow: now.toISOString(), examsNow: live.length };
}

const NoteInput = z.object({ attemptId: z.string().uuid(), note: z.string().trim().min(3).max(2000) });

/** Append an incident note to the attempt's proctoring session. */
export async function addIncidentNote(input: z.infer<typeof NoteInput>): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const p = NoteInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Note must be 3–2000 characters" };
  const user = await requireRole("proctor");
  const admin = createAdminClient();
  const { data: attempt } = await admin.from("exam_attempts").select("id, exams(starts_at)").eq("id", p.data.attemptId).maybeSingle();
  if (!attempt) return { ok: false, error: "Attempt not found" };
  const sessionId = await ensureProctoringSession({ attemptId: attempt.id, examStartsAt: (attempt.exams as { starts_at: string } | null)?.starts_at ?? new Date().toISOString() });
  const { data: ps } = await admin.from("proctoring_sessions").select("proctor_notes").eq("id", sessionId).maybeSingle();
  const notes = (Array.isArray(ps?.proctor_notes) ? ps!.proctor_notes : []) as unknown as ProctorNote[];
  const next: ProctorNote[] = [...notes, { at: new Date().toISOString(), by: user.id, by_name: user.full_name, note: p.data.note }];
  const { error } = await admin.from("proctoring_sessions").update({ proctor_notes: next as unknown as Json }).eq("id", sessionId);
  if (error) return { ok: false, error: error.message };
  await logActivity("exam.note", "exam_attempt", attempt.id, { note: p.data.note.slice(0, 200) });
  revalidatePath(`/proctor/attempts/${attempt.id}`);
  revalidatePath("/proctor/incidents");
  return { ok: true, count: next.length };
}

const TerminateInput = z.object({ attemptId: z.string().uuid(), reason: z.string().trim().min(5).max(1000) });

/** Terminate an in-progress attempt with a reason: status terminated, submitted_at set, flag appended. */
export async function terminateAttempt(input: z.infer<typeof TerminateInput>): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = TerminateInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Please give a reason (at least 5 characters)" };
  const user = await requireRole("proctor");
  const admin = createAdminClient();
  const { data: attempt } = await admin.from("exam_attempts").select("id, status, student_id, exams(subjects(name))").eq("id", p.data.attemptId).maybeSingle();
  if (!attempt) return { ok: false, error: "Attempt not found" };
  if (attempt.status !== "in_progress") return { ok: false, error: `Attempt is already ${attempt.status}` };
  const r = await finalizeAttempt(attempt.id, "terminated", { actorId: user.id, terminateReason: p.data.reason });
  if (!r.ok) return { ok: false, error: r.error };
  // Terminated attempts are not auto-sent to evaluators; the examination cell decides. Record the note too.
  await addIncidentNote({ attemptId: attempt.id, note: `TERMINATED: ${p.data.reason}` });
  try {
    const subject = ((attempt.exams as { subjects: { name: string } | null } | null)?.subjects?.name) ?? "your exam";
    await notifyUser({ userId: attempt.student_id, templateKey: "exam_terminated", vars: { exam: subject, reason: p.data.reason }, link: "/student/exams" });
  } catch {
    /* best-effort */
  }
  revalidatePath("/proctor");
  revalidatePath("/proctor/incidents");
  revalidatePath(`/proctor/attempts/${attempt.id}`);
  return { ok: true };
}

/** Toggle the legal-hold flag on a proctoring session (blocks purge after retention). */
export async function setLegalHold(input: { attemptId: string; hold: boolean }): Promise<{ ok: true; hold: boolean } | { ok: false; error: string }> {
  const p = z.object({ attemptId: z.string().uuid(), hold: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid request" };
  await requireRole("proctor");
  const admin = createAdminClient();
  const { data: attempt } = await admin.from("exam_attempts").select("id, exams(starts_at)").eq("id", p.data.attemptId).maybeSingle();
  if (!attempt) return { ok: false, error: "Attempt not found" };
  const sessionId = await ensureProctoringSession({ attemptId: attempt.id, examStartsAt: (attempt.exams as { starts_at: string } | null)?.starts_at ?? new Date().toISOString() });
  const { error } = await admin.from("proctoring_sessions").update({ legal_hold: p.data.hold }).eq("id", sessionId);
  if (error) return { ok: false, error: error.message };
  await logActivity(p.data.hold ? "exam.legal_hold_set" : "exam.legal_hold_cleared", "exam_attempt", attempt.id);
  revalidatePath(`/proctor/attempts/${attempt.id}`);
  revalidatePath("/proctor/incidents");
  return { ok: true, hold: p.data.hold };
}
