import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/db/types";

type Channel = Database["public"]["Enums"]["notification_channel"];

/**
 * Dashboard notification writer used by the faculty workspace.
 * Inserts with the service-role client because students cannot be targeted through RLS by faculty.
 * If a shared `@/lib/notify` module lands later, swap the implementation here (single call-site).
 */
export async function notifyUsers(userIds: string[], n: { type: string; title: string; body?: string; link?: string; channels?: Channel[]; payload?: Record<string, unknown> }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return 0;
  try {
    const admin = createAdminClient();
    const rows = ids.map((user_id) => ({ user_id, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null, payload: (n.payload ?? {}) as never, delivered_channels: n.channels ?? ["dashboard"] }));
    for (let i = 0; i < rows.length; i += 500) await admin.from("notifications").insert(rows.slice(i, i + 500));
    // Email / SMS / push copies: best-effort through the adapters (mock adapters log what they "sent").
    const extra = (n.channels ?? []).filter((c) => c !== "dashboard");
    if (extra.length) {
      const { loadAdapters } = await import("./adapters");
      const a = await loadAdapters();
      if (extra.includes("email") && a?.email?.send) {
        const { data: profiles } = await admin.from("profiles").select("email").in("id", ids);
        for (const p of profiles ?? []) if (p.email) await a.email.send({ to: p.email, subject: n.title, html: `<p>${n.body ?? ""}</p>` }).catch(() => {});
      }
      if (extra.includes("sms") && a?.sms?.send) {
        const { data: profiles } = await admin.from("profiles").select("mobile").in("id", ids);
        for (const p of profiles ?? []) if (p.mobile) await a.sms.send({ to: p.mobile, message: `SSU: ${n.title}` }).catch(() => {});
      }
    }
    return ids.length;
  } catch {
    return 0;
  }
}

export const notifyUser = (userId: string, n: Parameters<typeof notifyUsers>[1]) => notifyUsers([userId], n);
