import { requireRole, type Role } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "./app-shell";
import { getBranding } from "@/lib/branding";

/** Server wrapper used by every workspace layout: enforces role, loads unread count, renders the shell. */
export async function RoleLayout({ role, allow, children }: { role: string; allow: Role | Role[]; children: React.ReactNode }) {
  const user = await requireRole(allow);
  const supabase = await createClient();
  const [{ count }, { tagline, limits }] = await Promise.all([supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null), getBranding()]);
  return (
    <AppShell user={user} role={role} unread={count ?? 0} tagline={tagline} idleMinutes={limits.idleMinutes}>
      {children}
    </AppShell>
  );
}
