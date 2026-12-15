import type { Instrumentation } from "next";

/** Error-tracking hook: ships server errors to Sentry when SENTRY_DSN is set, otherwise logs structured JSON. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const payload = {
    t: new Date().toISOString(),
    level: "error",
    msg: (err as Error)?.message ?? String(err),
    stack: (err as Error)?.stack,
    path: request.path,
    method: request.method,
    routerKind: context.routerKind,
    routeType: context.routeType,
    app: "ssu-online",
  };
  console.error(JSON.stringify(payload));
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  try {
    // Minimal Sentry envelope without the SDK (keeps the dependency footprint small).
    const u = new URL(dsn);
    const projectId = u.pathname.replace("/", "");
    const key = u.username;
    const endpoint = `${u.protocol}//${u.host}/api/${projectId}/envelope/`;
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const event = { event_id: eventId, timestamp: Date.now() / 1000, platform: "node", level: "error", message: payload.msg, extra: payload, tags: { route: request.path } };
    const body = `${JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`;
    await fetch(endpoint, { method: "POST", headers: { "content-type": "application/x-sentry-envelope", "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${key}, sentry_client=ssu-online/1.0` }, body });
  } catch {
    /* never fail the request because error tracking failed */
  }
};

export async function register() {
  // Place for OpenTelemetry/Sentry SDK init if adopted later.
}
