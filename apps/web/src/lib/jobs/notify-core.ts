import { renderTemplate, type TemplateVars } from "./template";
import { logSystem, type JobContext } from "./types";

export type NotificationChannel = "dashboard" | "email" | "sms" | "push";

export interface DispatchInput {
  userId: string;
  templateKey: string;
  vars?: TemplateVars;
  /** Override template channels. `dashboard` is always included. */
  channels?: NotificationChannel[];
  link?: string;
  /** Extra JSON stored on the notification row. */
  payload?: Record<string, unknown>;
  /** Used when no template row exists for `templateKey`. */
  fallback?: { title: string; body?: string; sms?: string };
  /** Skip if a notification with this type whose payload contains these keys already exists (also merged into payload). */
  dedupe?: Record<string, unknown>;
}

export interface DispatchResult {
  notificationId: string | null;
  skipped: boolean;
  channels: NotificationChannel[];
  title: string;
  body: string;
}

interface TemplateRow {
  key: string;
  subject: string;
  body: string;
  sms: string | null;
  channels: NotificationChannel[];
}

const templateCache = new Map<string, TemplateRow | null>();

export async function loadTemplate(ctx: JobContext, key: string): Promise<TemplateRow | null> {
  if (templateCache.has(key)) return templateCache.get(key) ?? null;
  const { data } = await ctx.db.from("notification_templates").select("key, subject, body, sms, channels").eq("key", key).maybeSingle();
  const row = (data as TemplateRow | null) ?? null;
  templateCache.set(key, row);
  return row;
}

/**
 * Core notification pipeline shared by the app (`notifyUser`), the Edge `notify-dispatch` function and jobs:
 * render template -> insert `notifications` row -> deliver email/sms (hook or mock) -> audit `notify.sent`.
 */
/**
 * Always delivered by email/SMS, whatever the learner's preferences: money, exams, results, class changes,
 * certificates and account security. Everything else (reminders, nudges, community) respects notification_prefs.
 */
export const ESSENTIAL_TEMPLATES = new Set([
  "welcome", "application_status", "application_submitted", "reupload_requested", "fee_due", "fee_paid", "refund",
  "exam_registered", "exam_terminated", "result_published", "re_evaluation_resolved", "certificate_issued",
  "class_cancelled", "class_rescheduled", "mentor_assigned", "otp", "security",
]);

/** Drops email/SMS the learner opted out of — unless the message is essential. Mutates and returns `wanted`. */
export function applyPrefs(templateKey: string, wanted: Set<NotificationChannel>, prefs?: { email?: boolean; sms?: boolean } | null) {
  if (ESSENTIAL_TEMPLATES.has(templateKey)) return wanted;
  if (prefs?.email === false) wanted.delete("email");
  if (prefs?.sms === false) wanted.delete("sms");
  return wanted;
}

export async function dispatchNotification(ctx: JobContext, input: DispatchInput): Promise<DispatchResult> {
  const { db } = ctx;
  const vars = input.vars ?? {};
  const tpl = await loadTemplate(ctx, input.templateKey);
  const title = renderTemplate(tpl?.subject ?? input.fallback?.title ?? input.templateKey, vars);
  const body = renderTemplate(tpl?.body ?? input.fallback?.body ?? "", vars);
  const smsText = renderTemplate(tpl?.sms ?? input.fallback?.sms ?? body, vars);
  const wanted = new Set<NotificationChannel>(["dashboard", ...(input.channels ?? tpl?.channels ?? ["dashboard", "email"])]);

  if (input.dedupe) {
    const { data: existing } = await db
      .from("notifications")
      .select("id")
      .eq("user_id", input.userId)
      .eq("type", input.templateKey)
      .contains("payload", input.dedupe)
      .limit(1);
    if (existing && existing.length > 0) {
      return { notificationId: (existing[0] as { id: string }).id, skipped: true, channels: [], title, body };
    }
  }

  const { data: profile } = await db.from("profiles").select("email, mobile, full_name, notification_prefs").eq("id", input.userId).maybeSingle();
  const p = (profile as { email: string | null; mobile: string | null; full_name: string; notification_prefs?: { email?: boolean; sms?: boolean } | null } | null) ?? null;
  applyPrefs(input.templateKey, wanted, p?.notification_prefs);

  const delivered: NotificationChannel[] = ["dashboard"];
  const sends: Array<{ channel: "email" | "sms"; to: string; subject: string; body: string }> = [];
  if (wanted.has("email") && p?.email) sends.push({ channel: "email", to: p.email, subject: title, body });
  if (wanted.has("sms") && p?.mobile) sends.push({ channel: "sms", to: p.mobile, subject: title, body: smsText });
  // Web push is not configured (needs VAPID keys + subscriptions); it is not reported as delivered.

  for (const s of sends) {
    try {
      if (!ctx.hooks?.send) continue; // no sender configured: nothing was delivered on this channel
      await ctx.hooks.send(s);
      delivered.push(s.channel);
    } catch (e) {
      await logSystem(ctx, "notify.failed", "profile", input.userId, { channel: s.channel, error: String(e) });
    }
  }

  const { data: inserted, error } = await db
    .from("notifications")
    .insert({
      user_id: input.userId,
      type: input.templateKey,
      title,
      body,
      link: input.link ?? null,
      payload: { ...(input.payload ?? {}), ...(input.dedupe ?? {}) },
      delivered_channels: delivered,
    })
    .select("id")
    .single();
  if (error) throw new Error(`notification insert failed: ${error.message}`);
  const notificationId = (inserted as { id: string }).id;

  // "Sent" audit - this doubles as the mock delivery log (admin console shows what would have gone out).
  if (sends.length) {
    await db.from("activity_logs").insert(
      sends.map((s) => ({
        user_id: input.userId,
        role: "system",
        action: "notify.sent",
        entity_type: "notification",
        entity_id: notificationId,
        meta: {
          channel: s.channel,
          to: s.to,
          subject: s.subject,
          template: input.templateKey,
          mode: ctx.hooks?.send ? "adapter" : "mock",
          preview: s.body.slice(0, 200),
        },
        ip: "0.0.0.0",
        user_agent: "ssu-notify",
      })),
    );
  }

  return { notificationId, skipped: false, channels: delivered, title, body };
}
