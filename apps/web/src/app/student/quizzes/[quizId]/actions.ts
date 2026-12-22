"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, tryAdmin, notify } from "../../_lib/data";
import { selectQuestionIds } from "../../_lib/quiz";

/** Start a new attempt: pick questions per selection rules and redirect to the attempt page. */
export async function startQuizAttempt(formData: FormData) {
  const quizId = String(formData.get("quiz_id") ?? "");
  const { user, readOnly } = await getStudentContext();
  if (readOnly || !quizId) redirect(`/student/quizzes/${quizId}?error=readonly`);
  const supabase = await createClient();
  const { data: quiz } = await supabase.from("quizzes").select("*").eq("id", quizId).maybeSingle();
  if (!quiz) redirect("/student/subjects");
  if (quiz.chapter_id) {
    const { data: open } = await supabase.rpc("chapter_unlocked", { p_chapter_id: quiz.chapter_id });
    if (open === false) redirect(`/student/quizzes/${quizId}?error=locked`);
  }
  const { count } = await supabase.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("quiz_id", quizId).eq("student_id", user.id).not("submitted_at", "is", null);
  if ((count ?? 0) >= quiz.attempts_allowed) redirect(`/student/quizzes/${quizId}?error=attempts`);
  // resume an open attempt if one exists
  const { data: open } = await supabase.from("quiz_attempts").select("id").eq("quiz_id", quizId).eq("student_id", user.id).is("submitted_at", null).order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (open) redirect(`/student/quizzes/${quizId}/attempt/${open.id}`);

  const admin = tryAdmin();
  if (!admin) redirect(`/student/quizzes/${quizId}?error=start`);
  let ids: string[] = quiz.question_ids ?? [];
  if (admin) {
    let pool = admin.from("question_bank").select("id, difficulty").is("deleted_at", null).eq("exam_only", false).neq("type", "file_upload");
    const rules = (quiz.selection_rules ?? {}) as { chapter_ids?: string[] };
    if (rules.chapter_ids?.length) pool = pool.in("chapter_id", rules.chapter_ids);
    else if (quiz.chapter_id) pool = pool.eq("chapter_id", quiz.chapter_id);
    else if (quiz.subject_id) pool = pool.eq("subject_id", quiz.subject_id);
    const { data } = await pool.limit(500);
    ids = selectQuestionIds(quiz, data ?? []);
    if (!ids.length && quiz.subject_id) {
      const { data: wide } = await admin.from("question_bank").select("id, difficulty").eq("subject_id", quiz.subject_id).is("deleted_at", null).eq("exam_only", false).limit(200);
      ids = selectQuestionIds({ ...quiz, question_ids: [] }, wide ?? []);
    }
  }
  if (!ids.length) redirect(`/student/quizzes/${quizId}?error=noquestions`);
  // Created by the service role: the database refuses learner-made attempts, so nobody can pick their own questions.
  const { data: attempt, error } = await admin.from("quiz_attempts").insert({ quiz_id: quizId, student_id: user.id, question_ids: ids, answers: {} }).select("id").single();
  if (error || !attempt) redirect(`/student/quizzes/${quizId}?error=start`);
  await logActivity("quiz.start", "quiz", quizId, { attempt_id: attempt.id, questions: ids.length });
  redirect(`/student/quizzes/${quizId}/attempt/${attempt.id}`);
}

/** Debounced autosave from the quiz runner. */
export async function saveQuizAnswers(attemptId: string, answers: Record<string, unknown>) {
  const { user } = await getStudentContext();
  const supabase = await createClient();
  const { error } = await supabase.from("quiz_attempts").update({ answers: answers as never }).eq("id", attemptId).eq("student_id", user.id).is("submitted_at", null);
  return { ok: !error, at: new Date().toISOString(), error: error ? (/time is up/i.test(error.message) ? "Time is up — submit now to record your answers." : "Could not save. Check your connection.") : undefined };
}

/** Submit: grade via RPC, award badges, redirect to the result page. */
export async function submitQuizAttempt(attemptId: string, answers?: Record<string, unknown>) {
  const { user } = await getStudentContext();
  const supabase = await createClient();
  const { data: attempt } = await supabase.from("quiz_attempts").select("id, quiz_id, submitted_at").eq("id", attemptId).eq("student_id", user.id).maybeSingle();
  if (!attempt) redirect("/student/subjects");
  if (!attempt.submitted_at) {
    // Late saves are refused by the database once the time limit (+2 min grace) passes; the last saved answers are graded.
    if (answers) await supabase.from("quiz_attempts").update({ answers: answers as never }).eq("id", attemptId).eq("student_id", user.id);
    const { data: graded } = await supabase.rpc("grade_quiz_attempt", { p_attempt_id: attemptId });
    const g = (graded ?? {}) as { score?: number; max?: number; passed?: boolean };
    await logActivity("quiz.submit", "quiz", attempt.quiz_id, { attempt_id: attemptId, score: g.score, max: g.max, passed: g.passed });
    await awardQuizBadges(user.id, Boolean(g.passed));
  }
  revalidatePath(`/student/quizzes/${attempt.quiz_id}`);
  redirect(`/student/quizzes/${attempt.quiz_id}/result/${attemptId}`);
}

async function awardQuizBadges(studentId: string, passed: boolean) {
  const admin = tryAdmin();
  if (!admin) return;
  try {
    const { data: existing } = await admin.from("badges").select("key").eq("student_id", studentId);
    const have = new Set((existing ?? []).map((b) => b.key));
    const toAward: { key: string; label: string }[] = [];
    if (!have.has("first_quiz")) toAward.push({ key: "first_quiz", label: "First quiz completed" });
    if (passed && !have.has("quiz_master")) {
      const { count } = await admin.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("student_id", studentId).eq("passed", true);
      if ((count ?? 0) >= 5) toAward.push({ key: "quiz_master", label: "Quiz master — 5 quizzes passed" });
    }
    if (toAward.length) {
      await admin.from("badges").insert(toAward.map((b) => ({ student_id: studentId, ...b })));
      await notify(studentId, { type: "badge", title: `New badge: ${toAward.map((b) => b.label).join(", ")}`, link: "/student" });
    }
  } catch {
    /* badges are best effort */
  }
}
