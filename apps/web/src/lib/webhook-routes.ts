import "server-only";
import { completeEnrolment } from "@/lib/enrolment";
import { apiJson } from "@/lib/api-auth";
import { hasFn, loadAdapters } from "@/lib/integrations";
import { nodeJobContext } from "@/lib/job-runtime";
import {
  applyPaymentEvent,
  applyProctoringEvent,
  applyTurnitinReport,
  parsePaymentEvent,
  verifyHmacSignature,
  webhookSecret,
  type PaymentEvent,
  type ProctoringEventInput,
  type TurnitinReportInput,
} from "@/lib/jobs";

/**
 * Shared bodies for /api/webhooks/* (signature-verified) and /api/v1/{proctoring/events,turnitin/reports}
 * (API-key verified). Mirrors the Supabase Edge Functions so the app runs on Vercel alone.
 */

export async function handlePaymentsWebhook(request: Request): Promise<Response> {
  const raw = await request.text();
  const sig = request.headers.get("x-razorpay-signature") ?? request.headers.get("x-signature");
  const ctx = await nodeJobContext("webhook:payments");
  let ev: PaymentEvent | null = null;
  let valid = false;
  const a = await loadAdapters();
  if (a?.payment && hasFn(a.payment, "verifyWebhook")) {
    const v = await a.payment.verifyWebhook(raw, sig);
    valid = v.valid;
    ev = { event: v.event, paymentId: v.paymentId, orderId: v.orderId, amount: v.amount, status: v.status as PaymentEvent["status"], raw: v.raw };
  } else {
    valid = await verifyHmacSignature(webhookSecret(ctx.env, "RAZORPAY_WEBHOOK_SECRET"), raw, sig);
    try {
      ev = parsePaymentEvent(JSON.parse(raw));
    } catch {
      ev = null;
    }
  }
  if (!valid) return apiJson({ ok: false, error: "invalid signature" }, { status: 401 });
  if (!ev) return apiJson({ ok: false, error: "invalid JSON body" }, { status: 400 });
  const out = await applyPaymentEvent({ ...ctx, skipWelcome: true }, ev);
  // Workspace account, welcome with sign-in steps, mentor introduction (idempotent).
  if (out.ok && out.enrolment_id) await completeEnrolment(out.enrolment_id).catch((e) => console.warn("[payments] completeEnrolment failed:", (e as Error).message));
  return apiJson(out, { status: out.status });
}

function asArray<T>(x: unknown): T[] {
  if (Array.isArray(x)) return x as T[];
  if (x && typeof x === "object" && Array.isArray((x as { events?: unknown }).events)) return (x as { events: T[] }).events;
  return [x as T];
}

export async function handleProctoringEvents(request: Request, opts: { verifySignature: boolean; actor: string }): Promise<Response> {
  const raw = await request.text();
  const ctx = await nodeJobContext(opts.actor);
  if (opts.verifySignature) {
    const sig = request.headers.get("x-proctoring-signature") ?? request.headers.get("x-signature");
    if (!(await verifyHmacSignature(webhookSecret(ctx.env, "PROCTORING_WEBHOOK_SECRET"), raw, sig))) {
      return apiJson({ ok: false, error: "invalid signature" }, { status: 401 });
    }
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return apiJson({ ok: false, error: "invalid JSON body" }, { status: 400 });
  }
  const events = asArray<ProctoringEventInput>(body);
  const results = [];
  for (const ev of events) results.push(await applyProctoringEvent(ctx, ev));
  const allOk = results.every((r) => r.ok);
  const status = results.length === 1 ? results[0].status : allOk ? 200 : 207;
  return apiJson({ ok: allOk, results }, { status });
}

export async function handleTurnitinReports(request: Request, opts: { verifySignature: boolean; actor: string }): Promise<Response> {
  const raw = await request.text();
  const ctx = await nodeJobContext(opts.actor);
  if (opts.verifySignature) {
    const sig = request.headers.get("x-turnitin-signature") ?? request.headers.get("x-signature");
    if (!(await verifyHmacSignature(webhookSecret(ctx.env, "TURNITIN_WEBHOOK_SECRET"), raw, sig))) {
      return apiJson({ ok: false, error: "invalid signature" }, { status: 401 });
    }
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return apiJson({ ok: false, error: "invalid JSON body" }, { status: 400 });
  }
  const reports = asArray<TurnitinReportInput>(body);
  const results = [];
  for (const r of reports) results.push(await applyTurnitinReport(ctx, r));
  const allOk = results.every((r) => r.ok);
  const status = results.length === 1 ? results[0].status : allOk ? 200 : 207;
  return apiJson({ ok: allOk, results }, { status });
}
