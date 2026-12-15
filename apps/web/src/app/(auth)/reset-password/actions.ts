"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient as createSessionClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { newPasswordSchema } from "@/lib/password";

export type PasswordState = { error?: string; ok?: boolean };

const resetSchema = z.object({ password: newPasswordSchema, confirm: z.string() }).refine((v) => v.password === v.confirm, { message: "The two passwords do not match", path: ["confirm"] });

/** Set a new password after opening a reset link (the link signed the user in). Then sign out and return to /login. */
export async function setNewPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid password" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "This reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: /same/i.test(error.message) ? "Choose a password different from your current one." : error.message };
  await logActivity("auth.password_reset", "auth", user.id, {}, { userId: user.id });
  await supabase.auth.signOut();
  redirect("/login?reset=1");
}

const changeSchema = z.object({ current: z.string().min(1, "Enter your current password"), password: newPasswordSchema, confirm: z.string() }).refine((v) => v.password === v.confirm, { message: "The two passwords do not match", path: ["confirm"] });

/** Change password while signed in: re-checks the current password first. */
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const parsed = changeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Please sign in again." };
  // Verify the current password on a throw-away client so this session's cookies are untouched.
  const probe = createSessionClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: wrong } = await probe.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (wrong) {
    await logActivity("auth.password_change_failed", "auth", user.id, {}, { userId: user.id });
    return { error: "Your current password is incorrect." };
  }
  // (No probe.signOut(): its default global scope would also end this browser's session.)
  if (parsed.data.current === parsed.data.password) return { error: "Choose a password different from your current one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.message };
  await logActivity("auth.password_changed", "auth", user.id, {}, { userId: user.id });
  return { ok: true };
}
