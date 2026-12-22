"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser, logActivity } from "@/lib/auth";
import { createTicket, replyToTicket, updateTicket } from "@/lib/support/tickets";

const uuid = z.string().uuid();
const newSchema = z.object({
  category: z.enum(["academic", "technical", "exam", "fees", "other"]),
  subject: z.string().trim().min(4, "Give the ticket a short title").max(160),
  body: z.string().trim().min(10, "Add a few words about what happened").max(4000),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  subject_id: uuid.nullable().default(null),
});

export async function raiseTicket(fd: FormData) {
  const user = await requireUser();
  const p = newSchema.safeParse({ category: fd.get("category"), subject: fd.get("subject"), body: fd.get("body"), priority: fd.get("priority") || "normal", subject_id: fd.get("subject_id") || null });
  if (!p.success) redirect(`/helpcenter?tab=new&error=${encodeURIComponent(p.error.issues[0]?.message ?? "Check the form")}`);
  const r = await createTicket(user, p.data);
  if (!r.ok) redirect(`/helpcenter?tab=new&error=${encodeURIComponent(r.error)}`);
  await logActivity("support.ticket", "support_ticket", r.id, { category: p.data.category });
  revalidatePath("/helpcenter");
  redirect(`/helpcenter/${r.id}?created=1`);
}

export async function answerTicket(fd: FormData) {
  const user = await requireUser();
  const id = uuid.parse(fd.get("id"));
  const body = z.string().trim().min(2).max(4000).safeParse(fd.get("body"));
  if (!body.success) redirect(`/helpcenter/${id}?error=${encodeURIComponent("Write a reply first")}`);
  const r = await replyToTicket(user, id, body.data, fd.get("resolve") === "1");
  if (!r.ok) redirect(`/helpcenter/${id}?error=${encodeURIComponent(r.error)}`);
  await logActivity("support.reply", "support_ticket", id);
  revalidatePath(`/helpcenter/${id}`);
  redirect(`/helpcenter/${id}`);
}

export async function manageTicket(fd: FormData) {
  const user = await requireUser();
  const id = uuid.parse(fd.get("id"));
  const p = z.object({ status: z.enum(["open", "in_progress", "resolved"]).optional(), priority: z.enum(["low", "normal", "high"]).optional(), assigned_to: uuid.nullable().optional() })
    .parse({ status: fd.get("status") || undefined, priority: fd.get("priority") || undefined, assigned_to: fd.has("assigned_to") ? fd.get("assigned_to") || null : undefined });
  const r = await updateTicket(user, id, p);
  if (!r.ok) redirect(`/helpcenter/${id}?error=${encodeURIComponent(r.error)}`);
  await logActivity("support.manage", "support_ticket", id, p);
  revalidatePath(`/helpcenter/${id}`);
  redirect(`/helpcenter/${id}`);
}
