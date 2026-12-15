import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { adapterSendHook } from "@/lib/job-runtime";
import { dispatchNotification, type DispatchResult, type JobDb, type NotificationChannel, type TemplateVars } from "@/lib/jobs";

export type { NotificationChannel, TemplateVars };

export interface NotifyUserInput {
  userId: string;
  /** notification_templates.key (e.g. "fee_paid", "class_reminder"). Unknown keys fall back to the key as title. */
  templateKey: string;
  vars?: TemplateVars;
  /** Defaults to the template's channels; `dashboard` is always included. */
  channels?: NotificationChannel[];
  link?: string;
}

/**
 * Send a templated notification to one user: renders `notification_templates`, inserts a `notifications` row,
 * delivers email/SMS through `@ssu/adapters` (mock adapters just log) and records a `notify.sent` activity.
 * Safe to call from Server Actions and route handlers; never throws on delivery failures (only on DB insert failure).
 */
export async function notifyUser({ userId, templateKey, vars, channels, link }: NotifyUserInput): Promise<DispatchResult> {
  const db = createAdminClient() as unknown as JobDb;
  const send = await adapterSendHook();
  return dispatchNotification(
    { db, env: (k) => process.env[k], hooks: { send }, actor: "app" },
    { userId, templateKey, vars, channels, link, fallback: { title: templateKey.replace(/_/g, " ") } },
  );
}

/** Convenience: notify many users with the same template (sequential, best-effort). */
/** Fan-out with bounded concurrency (10 at a time): a batch of 40+ learners no longer waits on 40 sequential sends. */
export async function notifyUsers(userIds: string[], input: Omit<NotifyUserInput, "userId">, concurrency = 10): Promise<number> {
  const queue = Array.from(new Set(userIds));
  let n = 0;
  const worker = async () => {
    for (let userId = queue.shift(); userId; userId = queue.shift()) {
      try {
        const r = await notifyUser({ ...input, userId });
        if (!r.skipped) n++;
      } catch (e) {
        console.warn("[notify] failed for", userId, e instanceof Error ? e.message : e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return n;
}
