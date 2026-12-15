"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole, logActivity } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { notifyUsers } from "@/lib/notify";
import { getLearner } from "@/lib/mentor";

const schema = z.object({ studentId: z.string().uuid(), subject: z.string().trim().min(5, "Subject is too short").max(160), body: z.string().trim().min(10, "Describe the issue in a few sentences").max(4000) });

/** Escalate a learner to the OL Cell: support ticket (category "escalation") + interaction row + notification to all admins. */
export async function escalateToAdmin(formData: FormData) {
  const user = await requireRole("mentor");
  const parsed = schema.safeParse({ studentId: formData.get("studentId"), subject: formData.get("subject"), body: formData.get("body") });
  if (!parsed.success) redirect(`/mentor/learners/${formData.get("studentId")}?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Invalid input")}`);
  const { studentId, subject, body } = parsed.data;
  const learner = await getLearner(user.id, studentId);
  if (!learner) redirect("/mentor/learners");

  const supabase = await createClient();
  const { data: ticket, error } = await supabase.from("support_tickets").insert({ user_id: user.id, category: "escalation", subject: `[Mentor escalation] ${learner.full_name}: ${subject}`, body: `${body}\n\nLearner: ${learner.full_name} (${learner.enrolment?.enrolment_id ?? learner.email})\nRisk: ${learner.risk.level} (${learner.risk.score}) — ${learner.risk.reasons.join("; ") || "no flags"}` }).select("id").single();
  if (error) redirect(`/mentor/learners/${studentId}?error=${encodeURIComponent(error.message)}`);
  await supabase.from("mentor_interactions").insert({ mentor_id: user.id, student_id: studentId, channel: "meeting", note: `Escalated to admin: ${subject}`, escalated: true });

  const admin = createAdminClient();
  const { data: admins } = await admin.from("profiles").select("id").overlaps("roles", ["admin", "super_admin"]).eq("is_active", true);
  await notifyUsers((admins ?? []).map((a) => a.id), { templateKey: "mentor_escalation", vars: { mentor: user.full_name, learner: learner.full_name, subject, ticket_id: ticket.id, title: `Escalation: ${learner.full_name}`, body: subject }, link: `/admin/support?ticket=${ticket.id}` });
  await logActivity("mentor.escalated", "support_ticket", ticket.id, { student_id: studentId, subject });
  redirect(`/mentor/learners/${studentId}?escalated=1`);
}
