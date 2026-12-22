import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";
import { getBranding } from "@/lib/branding";

/** Same shell as the person's own workspace, so the Helpcenter never leaves the signed-in app. */
export default async function HelpcenterLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ count }, { tagline, limits }] = await Promise.all([supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null), getBranding()]);
  const order = ["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor", "helpdesk", "student"] as const;
  const role = order.find((r) => user.roles.includes(r)) ?? "student";
  return <AppShell user={user} role={role === "super_admin" ? "admin" : role} unread={count ?? 0} tagline={tagline} idleMinutes={limits.idleMinutes}>{children}</AppShell>;
}
