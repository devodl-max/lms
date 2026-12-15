/**
 * Webhook processing shared by the Edge Functions (`payments-webhook`, `proctoring-webhook`, `turnitin-webhook`)
 * and the Next.js routes under /api/webhooks/* and /api/v1/*.
 */
import { dispatchNotification } from "./notify-core";
import { hmacSha256Hex, logSystem, nowOf, randomId, safeEqual, type JobContext } from "./types";

// ---------------------------------------------------------------- signatures

/** Razorpay-style HMAC-SHA256(hex) of the raw body. Secret defaults to "mock" (the mock checkout signs with it). */
export async function verifyHmacSignature(secret: string, rawBody: string, signature: string | null | undefined): Promise<boolean> {
  if (!signature) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return safeEqual(expected, signature.trim().toLowerCase());
}

export function webhookSecret(env: JobContext["env"], key: "RAZORPAY_WEBHOOK_SECRET" | "PROCTORING_WEBHOOK_SECRET" | "TURNITIN_WEBHOOK_SECRET"): string {
  return env(key) || "mock";
}

// ---------------------------------------------------------------- payments

export interface PaymentEvent {
  event: string;
  paymentId?: string;
  orderId?: string;
  /** Major units (rupees). */
  amount?: number;
  status: "captured" | "failed" | "authorized" | "refunded" | "unknown";
  raw?: unknown;
}

/** Parse a Razorpay webhook body (also accepts the flat shape {order_id, payment_id, status, amount}). */
export function parsePaymentEvent(raw: unknown): PaymentEvent {
  const r = (raw ?? {}) as Record<string, unknown>;
  const payload = (r.payload ?? {}) as Record<string, unknown>;
  const payment = (payload.payment ?? {}) as Record<string, unknown>;
  const entity = ((payment.entity ?? r.payment ?? r) ?? {}) as Record<string, unknown>;
  const event = String(r.event ?? "payment.captured");
  const entStatus = String(entity.status ?? "");
  const status: PaymentEvent["status"] =
    entStatus === "failed" || event.endsWith(".failed") ? "failed" : event.startsWith("refund") || entStatus === "refunded" ? "refunded" : entStatus === "authorized" ? "authorized" : "captured";
  const amountMinor = typeof entity.amount === "number" ? entity.amount : typeof entity.amount === "string" ? Number(entity.amount) : undefined;
  return {
    event,
    paymentId: (entity.id as string | undefined) ?? (entity.payment_id as string | undefined) ?? (entity.paymentId as string | undefined),
    orderId: (entity.order_id as string | undefined) ?? (entity.orderId as string | undefined),
    amount: amountMinor !== undefined && !Number.isNaN(amountMinor) ? amountMinor / 100 : undefined,
    status,
    raw,
  };
}

/** Next number from the receipt sequence (migration 0011); falls back to an id-derived number if the RPC is unavailable. */
async function allocateReceiptNo(db: unknown, now: Date, paymentRowId: string): Promise<string> {
  try {
    const { data } = await (db as { rpc: (fn: string) => PromiseLike<{ data: unknown }> }).rpc("next_receipt_no");
    if (typeof data === "string" && data) return data;
  } catch {
    /* fall back below */
  }
  return receiptNo(now, paymentRowId);
}

export function receiptNo(now: Date, paymentRowId: string): string {
  const y = now.getFullYear();
  return `SSU/RCPT/${y}/${paymentRowId.replace(/-/g, "").slice(-8).toUpperCase()}`;
}

export interface PaymentOutcome {
  ok: boolean;
  status: number;
  message: string;
  payment_id?: string;
  invoice_id?: string;
  receipt_no?: string;
  enrolment_id?: string;
  duplicate?: boolean;
}

/**
 * Apply a verified payment event: payments -> captured/failed, invoice -> paid, receipt_no, fee_paid notification,
 * and for application fees: transition_application(FEE_PAID) + enrol_from_application.
 */
export async function applyPaymentEvent(ctx: JobContext, ev: PaymentEvent): Promise<PaymentOutcome> {
  const { db } = ctx;
  const now = nowOf(ctx);
  if (!ev.orderId && !ev.paymentId) return { ok: false, status: 400, message: "order_id or payment id missing" };

  let q = db.from("payments").select("id, invoice_id, student_id, amount, status, receipt_no, order_id, payment_id");
  q = ev.orderId ? q.eq("order_id", ev.orderId) : q.eq("payment_id", ev.paymentId);
  const { data: pay } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
  type PayRow = { id: string; invoice_id: string; student_id: string; amount: number; status: string; receipt_no: string | null };
  const p = pay as PayRow | null;
  if (!p) return { ok: false, status: 404, message: "payment not found for order" };

  if (ev.status === "failed") {
    await db.from("payments").update({ status: "failed", payment_id: ev.paymentId ?? null, raw: ev.raw ?? {} }).eq("id", p.id);
    await logSystem(ctx, "payment.failed", "payment", p.id, { order_id: ev.orderId });
    return { ok: true, status: 200, message: "payment marked failed", payment_id: p.id, invoice_id: p.invoice_id };
  }
  if (ev.status !== "captured" && ev.status !== "authorized") {
    return { ok: true, status: 200, message: `event ${ev.event} ignored`, payment_id: p.id };
  }
  if (p.status === "captured" && p.receipt_no) {
    return { ok: true, status: 200, message: "already captured", duplicate: true, payment_id: p.id, invoice_id: p.invoice_id, receipt_no: p.receipt_no };
  }

  const receipt = p.receipt_no ?? (await allocateReceiptNo(db, now, p.id));
  const { error: pErr } = await db
    .from("payments")
    .update({ status: "captured", payment_id: ev.paymentId ?? null, receipt_no: receipt, raw: ev.raw ?? {}, amount: ev.amount ?? p.amount })
    .eq("id", p.id);
  if (pErr) return { ok: false, status: 500, message: pErr.message };
  const { data: inv } = await db
    .from("invoices")
    .update({ status: "paid", paid_at: now.toISOString() })
    .eq("id", p.invoice_id)
    .select("id, application_id, enrolment_id, student_id, amount, invoice_no")
    .single();
  type InvRow = { id: string; application_id: string | null; enrolment_id: string | null; student_id: string; amount: number; invoice_no: string };
  const invoice = inv as InvRow | null;
  await logSystem(ctx, "payment.captured", "payment", p.id, { invoice_id: p.invoice_id, receipt_no: receipt, amount: ev.amount ?? p.amount, gateway_payment_id: ev.paymentId });

  await dispatchNotification(ctx, {
    userId: p.student_id,
    templateKey: "fee_paid",
    vars: { amount: ev.amount ?? p.amount, receipt },
    link: "/student/fees",
    payload: { payment_id: p.id, invoice_id: p.invoice_id, receipt_no: receipt },
  });

  let enrolmentId: string | undefined;
  if (invoice?.application_id) {
    const { data: app } = await db.from("applications").select("id, status, user_id").eq("id", invoice.application_id).maybeSingle();
    const a = app as { id: string; status: string; user_id: string | null } | null;
    if (a && (a.status === "SHORTLISTED" || a.status === "FEE_PAID")) {
      if (a.status === "SHORTLISTED") {
        const { error: tErr } = await db.rpc("transition_application", { p_application_id: a.id, p_to: "FEE_PAID", p_reason: `Fee paid, receipt ${receipt}` });
        if (tErr) await logSystem(ctx, "application.transition_failed", "application", a.id, { error: tErr.message });
      }
      const { data: enr, error: eErr } = await db.rpc("enrol_from_application", { p_application_id: a.id });
      if (eErr) {
        await logSystem(ctx, "enrolment.failed", "application", a.id, { error: eErr.message });
      } else {
        enrolmentId = enr as string;
        const { data: e } = await db.from("enrolments").select("enrolment_id, workspace_email, profiles:student_id(email)").eq("id", enrolmentId).maybeSingle();
        const er = e as { enrolment_id: string; workspace_email: string | null; profiles: { email: string | null } | null } | null;
        if (a.user_id && !ctx.skipWelcome) {
          await dispatchNotification(ctx, {
            userId: a.user_id,
            templateKey: "welcome",
            vars: { enrolment_id: er?.enrolment_id ?? "", email: er?.workspace_email ?? er?.profiles?.email ?? "" },
            link: "/student",
            dedupe: { enrolment: enrolmentId },
          });
        }
        await logSystem(ctx, "enrolment.created", "enrolment", enrolmentId, { application_id: a.id, enrolment_id: er?.enrolment_id });
      }
    }
  }
  return { ok: true, status: 200, message: "captured", payment_id: p.id, invoice_id: p.invoice_id, receipt_no: receipt, enrolment_id: enrolmentId };
}

// ---------------------------------------------------------------- proctoring

export interface ProctoringEventInput {
  sessionRef: string;
  type: string;
  severity: "low" | "medium" | "high";
  at?: string;
  note?: string;
  meta?: Record<string, unknown>;
}

export interface ProctoringOutcome {
  ok: boolean;
  status: number;
  message: string;
  flag?: Record<string, unknown>;
  exam_attempt_id?: string;
}

/** Append a vendor flag to proctoring_sessions.flags and exam_attempts.flags. */
export async function applyProctoringEvent(ctx: JobContext, ev: ProctoringEventInput): Promise<ProctoringOutcome> {
  const { db } = ctx;
  if (!ev?.sessionRef || !ev.type) return { ok: false, status: 400, message: "sessionRef and type are required" };
  const sev = (["low", "medium", "high"] as const).includes(ev.severity) ? ev.severity : "low";
  const { data: ps } = await db.from("proctoring_sessions").select("id, exam_attempt_id, flags, created_at").eq("session_ref", ev.sessionRef).maybeSingle();
  const sess = ps as { id: string; exam_attempt_id: string; flags: unknown[]; created_at: string } | null;
  if (!sess) return { ok: false, status: 404, message: "proctoring session not found" };
  const at = ev.at ? new Date(ev.at) : nowOf(ctx);
  const flag = {
    id: randomId("flag"),
    type: ev.type,
    severity: sev,
    at: at.toISOString(),
    t: Math.max(0, Math.round((at.getTime() - new Date(sess.created_at).getTime()) / 1000)),
    note: ev.note ?? null,
    source: "vendor",
    ...(ev.meta ? { meta: ev.meta } : {}),
  };
  const flags = [...(Array.isArray(sess.flags) ? sess.flags : []), flag];
  const { error: e1 } = await db.from("proctoring_sessions").update({ flags }).eq("id", sess.id);
  if (e1) return { ok: false, status: 500, message: e1.message };
  const { data: att } = await db.from("exam_attempts").select("flags").eq("id", sess.exam_attempt_id).maybeSingle();
  const prev = (att as { flags: unknown[] } | null)?.flags;
  const { error: e2 } = await db
    .from("exam_attempts")
    .update({ flags: [...(Array.isArray(prev) ? prev : []), flag] })
    .eq("id", sess.exam_attempt_id);
  if (e2) return { ok: false, status: 500, message: e2.message };
  await logSystem(ctx, "proctoring.flag", "exam_attempt", sess.exam_attempt_id, { session_ref: ev.sessionRef, type: ev.type, severity: sev });
  return { ok: true, status: 200, message: "flag recorded", flag, exam_attempt_id: sess.exam_attempt_id };
}

// ---------------------------------------------------------------- turnitin

export interface TurnitinReportInput {
  submissionId: string;
  similarityScore: number;
  reportUrl?: string;
  status?: string;
}

export async function applyTurnitinReport(ctx: JobContext, r: TurnitinReportInput): Promise<{ ok: boolean; status: number; message: string }> {
  if (!r?.submissionId || typeof r.similarityScore !== "number") return { ok: false, status: 400, message: "submissionId and numeric similarityScore are required" };
  const score = Math.max(0, Math.min(100, r.similarityScore));
  const { data, error } = await ctx.db
    .from("submissions")
    .update({ similarity_score: score, similarity_report_url: r.reportUrl ?? null })
    .eq("id", r.submissionId)
    .select("id, student_id, assignment_id")
    .maybeSingle();
  if (error) return { ok: false, status: 500, message: error.message };
  if (!data) return { ok: false, status: 404, message: "submission not found" };
  const row = data as { id: string; student_id: string; assignment_id: string };
  await logSystem(ctx, "turnitin.report", "submission", row.id, { similarity: score, report_url: r.reportUrl ?? null, assignment_id: row.assignment_id });
  return { ok: true, status: 200, message: "similarity recorded" };
}
