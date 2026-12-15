"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, notify, adminUserIds } from "./_lib/data";
import { FEEDBACK_KEYS } from "./_lib/feedback";

/* ---------------- Support tickets ---------------- */
const ticketSchema = z.object({
  category: z.enum(["technical", "academic", "fees", "exam", "other"]),
  subject: z.string().trim().min(4, "Subject is too short").max(160),
  body: z.string().trim().min(10, "Please describe the problem in a sentence or two").max(5000),
});

export async function createTicket(formData: FormData) {
  const { user } = await getStudentContext();
  const parsed = ticketSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/student/support?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Invalid input")}`);
  const supabase = await createClient();
  const { data, error } = await supabase.from("support_tickets").insert({ user_id: user.id, ...parsed.data }).select("id").single();
  if (error || !data) redirect(`/student/support?error=${encodeURIComponent(error?.message ?? "Could not create ticket")}`);
  await notify(await adminUserIds(), { type: "support_ticket", title: `New ${parsed.data.category} ticket`, body: parsed.data.subject, link: "/admin/support" });
  await logActivity("support.ticket.create", "support_ticket", data.id, { category: parsed.data.category });
  revalidatePath("/student/support");
  redirect("/student/support?created=1");
}

export async function replyTicket(formData: FormData) {
  const { user } = await getStudentContext();
  const id = z.string().uuid().parse(formData.get("id"));
  const body = z.string().trim().min(1).max(5000).parse(formData.get("body"));
  const supabase = await createClient();
  const { data: t } = await supabase.from("support_tickets").select("id, replies, status, user_id").eq("id", id).maybeSingle();
  if (!t || t.user_id !== user.id) return;
  const replies = [...(Array.isArray(t.replies) ? t.replies : []), { by: user.id, name: user.full_name, at: new Date().toISOString(), body }];
  await supabase.from("support_tickets").update({ replies, status: t.status === "resolved" ? "open" : t.status }).eq("id", id);
  await logActivity("support.ticket.reply", "support_ticket", id);
  revalidatePath("/student/support");
}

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
