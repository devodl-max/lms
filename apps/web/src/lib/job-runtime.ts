import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { hasFn, loadAdapters } from "@/lib/integrations";
import type { JobContext, JobDb, JobHooks } from "@/lib/jobs";

/** Email/SMS delivery through `@ssu/adapters` when present (mock adapters log what they "send"). */
export async function adapterSendHook(): Promise<JobHooks["send"] | undefined> {
  const a = await loadAdapters();
  if (!a) return undefined;
  const email = hasFn(a.email, "send") ? a.email : undefined;
  const sms = hasFn(a.sms, "send") ? a.sms : undefined;
  if (!email && !sms) return undefined;
  return async (msg) => {
    if (msg.channel === "email") {
      if (!email) return;
      await email.send({ to: msg.to, subject: msg.subject, text: msg.body, html: `<p>${msg.body.replace(/\n/g, "<br/>")}</p>` });
    } else {
      if (!sms) return;
      await sms.send({ to: msg.to, text: msg.body });
    }
  };
}

/** Build a Node-side JobContext (service-role client, process.env, adapter hooks). */
export async function nodeJobContext(actor = "vercel-cron"): Promise<JobContext> {
  const db = createAdminClient() as unknown as JobDb;
  const hooks: JobHooks = { send: await adapterSendHook() };
  const a = await loadAdapters();
  if ((process.env.ADAPTER_MEETINGS ?? "mock") !== "mock" && a?.meetings && hasFn(a.meetings, "createMeeting")) {
    const m = a.meetings;
    hooks.createMeeting = (i) => m.createMeeting(i);
    hooks.getAttendanceReport = (id) => m.getAttendanceReport(id);
    hooks.getRecording = (id) => m.getRecording(id);
  }
  return { db, env: (k) => process.env[k], hooks, actor };
}
