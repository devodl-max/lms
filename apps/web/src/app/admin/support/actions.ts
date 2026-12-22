"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, ok, type ActionResult } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";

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
