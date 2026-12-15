"use server";
import { redirect } from "next/navigation";
import { istLocalToIso } from "@/lib/timetable";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getLearner } from "@/lib/mentor";

const schema = z.object({
  studentId: z.string().uuid("Choose a learner"),
  channel: z.enum(["call", "email", "chat", "meeting"]),
  note: z.string().trim().min(3, "Add a short note").max(2000),
  occurredAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Enter a valid date/time"),
});

/** Log a mentor–learner interaction (RLS: mentor_interactions_rw requires mentor_id = auth.uid()). */
export async function logInteraction(formData: FormData) {
  const user = await requireRole("mentor");
  const parsed = schema.safeParse({ studentId: formData.get("studentId"), channel: formData.get("channel"), note: formData.get("note"), occurredAt: formData.get("occurredAt") });
  if (!parsed.success) redirect(`/mentor/interactions?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Invalid input")}&student=${formData.get("studentId") ?? ""}`);
  const { studentId, channel, note, occurredAt } = parsed.data;
  if (!(await getLearner(user.id, studentId))) redirect("/mentor/interactions?error=That%20learner%20is%20not%20assigned%20to%20you");
  const supabase = await createClient();
  const { data, error } = await supabase.from("mentor_interactions").insert({ mentor_id: user.id, student_id: studentId, channel, note, occurred_at: istLocalToIso(occurredAt) }).select("id").single();
  if (error) redirect(`/mentor/interactions?error=${encodeURIComponent(error.message)}&student=${studentId}`);
  await logActivity("mentor.interaction_logged", "mentor_interaction", data.id, { student_id: studentId, channel });
  revalidatePath("/mentor");
  redirect(`/mentor/interactions?saved=1`);
}
