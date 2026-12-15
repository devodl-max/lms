import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyUser } from "@/lib/notify";

type Channel = "dashboard" | "email" | "sms" | "push";

export type NotifyInput = {
  /** Profile id for the dashboard notification (optional for applicants without accounts). */
  userId?: string | null;
  /** Direct contact details for email/SMS (used when the person has no account yet). */
  email?: string | null;
  mobile?: string | null;
  templateKey: string;
  vars: Record<string, string | number | null | undefined>;
  channels?: Channel[];
  link?: string;
};

function clean(vars: NotifyInput["vars"]): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  Object.entries(vars).forEach(([k, v]) => { if (v !== null && v !== undefined) out[k] = v; });
  return out;
}

/**
 * Sends a templated notification (dashboard + email + SMS).
 * - With a userId: delegates to `notifyUser` (templates, notifications row, adapters, activity log).
 * - Without one (applicant who has not signed in yet): renders `notification_templates` and sends via `@ssu/adapters` sendMulti.
 * Never throws — notification failures must not break admin flows.
 */
export async function notify(input: NotifyInput): Promise<{ delivered: Channel[] }> {
  const delivered: Channel[] = [];
  const vars = clean(input.vars);
  try {
    if (input.userId) {
      const r = await notifyUser({ userId: input.userId, templateKey: input.templateKey, vars, channels: input.channels, link: input.link });
      if (!r.skipped) (r.channels as Channel[]).forEach((c) => delivered.push(c));
      return { delivered };
    }
    if (!input.email && !input.mobile) return { delivered };
    const db = createAdminClient();
    const { data: tpl } = await db.from("notification_templates").select("*").eq("key", input.templateKey).maybeSingle();
    const channels = (input.channels ?? (tpl?.channels as Channel[] | null) ?? ["email", "sms"]).filter((c): c is "email" | "sms" => c === "email" || c === "sms");
    const { sendMulti } = await import("@ssu/adapters");
    const res = await sendMulti({
      channels,
      to: { email: input.email ?? undefined, mobile: input.mobile ?? undefined },
      subject: tpl?.subject ?? input.templateKey.replace(/_/g, " "),
      body: tpl?.body ?? JSON.stringify(vars),
      sms: tpl?.sms ?? undefined,
      vars,
    });
    if (res.email && res.email.status !== "skipped" && res.email.status !== "failed") delivered.push("email");
    if (res.sms && res.sms.status !== "skipped" && res.sms.status !== "failed") delivered.push("sms");
  } catch (e) {
    console.warn("[p1-notify] failed", (e as Error).message);
  }
  return { delivered };
}
