"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser, logActivity } from "@/lib/auth";

/** Email / SMS for non-essential messages (essential ones — fees, exams, results, class changes — always arrive). */
export async function updateNotificationPrefs(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  await supabase.from("profiles").update({ notification_prefs: { email: formData.get("email") === "on", sms: formData.get("sms") === "on" } }).eq("id", user.id);
  await logActivity("profile.notification_prefs", "profile", user.id, { email: formData.get("email") === "on", sms: formData.get("sms") === "on" });
  revalidatePath("/me/notifications");
}

export async function updateProfile(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const get = (k: string) => (String(formData.get(k) ?? "").trim() || null);
  await supabase.from("profiles").update({
    full_name: get("full_name") ?? user.full_name,
    mobile: get("mobile"),
    // Disabled (locked) fields are not submitted; leave them untouched rather than clearing them.
    ...(formData.has("dob") ? { dob: get("dob") } : {}),
    gender: get("gender"),
    ...(formData.has("category") ? { category: get("category") } : {}),
    photo_url: get("photo_url"),
    address: { line: get("address") },
  }).eq("id", user.id);
  await logActivity("profile.update", "profile", user.id);
  revalidatePath("/me/profile");
}
