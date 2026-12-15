"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { STATUS_COOKIE_PREFIX, applyCookieOpts, canViewTracking } from "@/lib/apply";
import { createFeeOrder } from "@/lib/fees-lite";

/** Public status lookup: tracking id + registered email or mobile → sets a verification cookie and opens the tracker. */
export async function lookupApplication(formData: FormData) {
  const parsed = z.object({ trackingId: z.string().trim().toUpperCase().regex(/^SSU-\d{2}-[A-Z0-9]{8}$/, "bad"), contact: z.string().trim().min(5) }).safeParse({ trackingId: formData.get("trackingId"), contact: formData.get("contact") });
  if (!parsed.success) redirect(`/apply/status?error=format&tid=${encodeURIComponent(String(formData.get("trackingId") ?? ""))}`);
  const { trackingId, contact } = parsed.data;
  const admin = createAdminClient();
  const { data: app } = await admin.from("applications").select("id, email, mobile").eq("tracking_id", trackingId).maybeSingle();
  const c = contact.toLowerCase().replace(/\s+/g, "");
  const match = !!app && ((app.email && app.email.toLowerCase() === c) || (app.mobile && (app.mobile === c || app.mobile === c.replace(/^\+?91/, ""))));
  if (!app || !match) {
    await logActivity("application.lookup_failed", "application", trackingId, {}, { system: true });
    redirect(`/apply/status?error=nomatch&tid=${encodeURIComponent(trackingId)}`);
  }
  (await cookies()).set(STATUS_COOKIE_PREFIX + trackingId, "1", await applyCookieOpts());
  await logActivity("application.lookup", "application", app.id, {}, { system: true });
  redirect(`/apply/status/${trackingId}`);
}

/** "Pay now" on the fee card: creates invoice + gateway order and opens the checkout page. */
export async function payNow(formData: FormData) {
  const trackingId = z.string().trim().min(6).parse(formData.get("trackingId"));
  const { data: app } = await createAdminClient().from("applications").select("user_id, email").eq("tracking_id", trackingId).maybeSingle();
  if (!(await canViewTracking(trackingId, app))) redirect(`/apply/status?error=verify&tid=${encodeURIComponent(trackingId)}`);
  const r = await createFeeOrder(trackingId);
  if (!r.ok) redirect(`/apply/status/${trackingId}?error=${encodeURIComponent(r.error)}`);
  redirect(`/pay/${r.orderId}`);
}
