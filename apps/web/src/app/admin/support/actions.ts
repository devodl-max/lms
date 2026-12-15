"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, notifyUsers, ok, type ActionResult } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";

const uuid = z.string().uuid();

export async function assignTicket(ticketId: string, fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const o = formObject(fd);
  const to = typeof o.assigned_to === "string" && uuid.safeParse(o.assigned_to).success ? o.assigned_to : null;
  const { error } = await admin.from("support_tickets").update({ assigned_to: to, status: to ? "in_progress" : "open" }).eq("id", ticketId);
  if (error) return fail(error.message);
  if (to) await notifyUsers(admin, [to], "ticket_assigned", {}, { titleOverride: "Support ticket assigned to you", bodyOverride: "A support ticket was assigned to you. Open Admin → Support Tickets.", link: `/admin/support?id=${ticketId}`, channels: ["dashboard", "email"] });
  await audit("admin.ticket.assign", "support_ticket", ticketId, { assigned_to: to });
  revalidatePath("/admin/support");
  return ok(to ? "Ticket assigned" : "Ticket unassigned");
}

const replySchema = z.object({ body: z.string().min(2).max(4000), resolve: z.string().optional() });
export async function replyTicket(ticketId: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = replySchema.safeParse(formObject(fd));
  if (!parsed.success) return fail("Reply text required");
  const { data: t } = await admin.from("support_tickets").select("id, user_id, subject, replies, status").eq("id", ticketId).maybeSingle();
  if (!t) return fail("Ticket not found");
  const replies = [...(((t.replies as unknown) as unknown[]) ?? []), { by: user.id, by_name: user.full_name, role: "admin", body: parsed.data.body, at: new Date().toISOString() }];
  const resolve = parsed.data.resolve === "on";
  const { error } = await admin.from("support_tickets").update({ replies: replies as Json, status: resolve ? "resolved" : t.status === "open" ? "in_progress" : t.status }).eq("id", ticketId);
  if (error) return fail(error.message);
  await notifyUsers(admin, [t.user_id], "ticket_reply", {}, { titleOverride: `Reply on your ticket: ${t.subject}`, bodyOverride: parsed.data.body.slice(0, 500), link: "/student/support", channels: ["dashboard", "email"] });
  await audit("admin.ticket.reply", "support_ticket", ticketId, { resolved: resolve });
  revalidatePath("/admin/support");
  return ok(resolve ? "Replied and resolved" : "Reply sent");
}

export async function setTicketStatus(ticketId: string, status: "open" | "in_progress" | "resolved"): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: t } = await admin.from("support_tickets").select("user_id, subject").eq("id", ticketId).maybeSingle();
  if (!t) return fail("Ticket not found");
  const { error } = await admin.from("support_tickets").update({ status }).eq("id", ticketId);
  if (error) return fail(error.message);
  if (status === "resolved") await notifyUsers(admin, [t.user_id], "ticket_resolved", {}, { titleOverride: `Ticket resolved: ${t.subject}`, bodyOverride: "Your support ticket has been marked resolved. Reply to reopen it.", link: "/student/support", channels: ["dashboard", "email"] });
  await audit("admin.ticket.status", "support_ticket", ticketId, { status });
  revalidatePath("/admin/support");
  return ok(`Ticket ${status.replace("_", " ")}`);
}

const helpdeskSchema = z.object({ email: z.string().email(), phone: z.string().min(5).max(30), hours: z.string().max(120), whatsapp: z.string().max(30).optional(), escalation_email: z.string().email().optional().or(z.literal("")), sla_hours: z.coerce.number().int().min(1).max(168) });
export async function saveHelpdesk(fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = helpdeskSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { error } = await admin.from("platform_settings").upsert({ key: "helpdesk", value: parsed.data as Json, updated_by: user.id }, { onConflict: "key" });
  if (error) return fail(error.message);
  await audit("admin.settings.update", "platform_settings", "helpdesk");
  revalidatePath("/admin/support"); revalidatePath("/admin/settings");
  return ok("Helpdesk contacts saved");
}
