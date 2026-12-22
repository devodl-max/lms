"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext } from "./_lib/data";
import { FEEDBACK_KEYS } from "./_lib/feedback";

/* ---------------- End-of-subject / end-of-semester feedback ---------------- */
export async function submitFeedback(formData: FormData) {
  const { user, semester } = await getStudentContext();
  const type = z.enum(["end_of_subject", "end_of_semester"]).parse(formData.get("type"));
  const rawSubject = String(formData.get("subject_id") ?? "");
  const subjectId = type === "end_of_subject" && rawSubject ? z.string().uuid().parse(rawSubject) : null;
  if (type === "end_of_subject" && !subjectId) redirect("/student/feedback?error=" + encodeURIComponent("Choose a subject"));
  const ratings: Record<string, number> = {};
  for (const { key } of FEEDBACK_KEYS) {
    const v = Number(formData.get(key));
    if (v >= 1 && v <= 5) ratings[key] = v;
  }
  if (Object.keys(ratings).length < 3) redirect("/student/feedback?error=" + encodeURIComponent("Please rate at least three areas"));
  const comments = String(formData.get("comments") ?? "").trim().slice(0, 3000) || null;
  const supabase = await createClient();
  const { error } = await supabase.from("feedback_forms").insert({ type, subject_id: subjectId, batch_semester_id: semester?.id ?? null, student_id: user.id, ratings, comments });
  if (error) redirect("/student/feedback?error=" + encodeURIComponent(error.message));
  await logActivity("feedback.submit", "feedback_form", subjectId ?? semester?.id ?? undefined, { type });
  revalidatePath("/student/feedback");
  redirect("/student/feedback?thanks=1");
}
