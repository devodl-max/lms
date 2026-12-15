import { createHmac, timingSafeEqual } from "node:crypto";
import { mockLog } from "../mock-log";
import type {
  CaptureResult,
  CreateOrderInput,
  CreateOrderResult,
  PaymentAdapter,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from "./types";

export const MOCK_WEBHOOK_SECRET = "mock";

const orders = new Map<string, { amount: number; currency: string; invoiceId: string; studentId: string }>();

/** Signs a raw webhook body the way the mock checkout page does (sha256 HMAC, secret "mock"). */
export function signMockWebhook(rawBody: string): string {
  return createHmac("sha256", MOCK_WEBHOOK_SECRET).update(rawBody).digest("hex");
}

/** Builds a webhook body + signature the mock checkout page can POST to /api/webhooks/payments. */
export function buildMockWebhookBody(args: {
  orderId: string;
  paymentId?: string;
  status?: "captured" | "failed";
  amount?: number;
}): { body: string; signature: string } {
  const o = orders.get(args.orderId);
  const amountMajor = args.amount ?? o?.amount ?? 0;
  const payload = {
    event: args.status === "failed" ? "payment.failed" : "payment.captured",
    payload: {
      payment: {
        entity: {
          id: args.paymentId ?? `pay_mock_${Date.now()}`,
          order_id: args.orderId,
          amount: Math.round(amountMajor * 100),
          currency: o?.currency ?? "INR",
          status: args.status ?? "captured",
        },
      },
    },
  };
  const body = JSON.stringify(payload);
  return { body, signature: signMockWebhook(body) };
}

export const mockPayment: PaymentAdapter = {
  name: "mock",

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const currency = input.currency ?? "INR";
    const orderId = `order_mock_${Date.now()}`;
    orders.set(orderId, { amount: input.amount, currency, invoiceId: input.invoiceId, studentId: input.studentId });
    const mockCheckoutUrl = `/student/fees/mock-checkout?order=${encodeURIComponent(orderId)}`;
    mockLog("payment", "createOrder", `${orderId} for invoice ${input.invoiceId}: ${currency} ${input.amount}`, {
      ...input,
      orderId,
      mockCheckoutUrl,
    });
    return {
      orderId,
      gateway: "mock",
      checkout: { orderId, amount: Math.round(input.amount * 100), currency, mockCheckoutUrl },
    };
  },

  async verifyWebhook(rawBody, signatureHeader): Promise<WebhookVerification> {
    const expected = signMockWebhook(rawBody);
    const given = (signatureHeader ?? "").trim();
    const valid =
      given.length === expected.length && timingSafeEqual(Buffer.from(given, "utf8"), Buffer.from(expected, "utf8"));
    let parsed: any = {};
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      /* ignore malformed body; valid will usually be false anyway */
    }
    const entity = parsed?.payload?.payment?.entity ?? parsed?.payment ?? parsed ?? {};
    const event: string = parsed?.event ?? "payment.captured";
    const status = entity.status === "failed" || event.endsWith("failed") ? "failed" : "captured";
    const result: WebhookVerification = {
      valid,
      event,
      paymentId: entity.id ?? entity.paymentId,
      orderId: entity.order_id ?? entity.orderId,
      amount: typeof entity.amount === "number" ? entity.amount / 100 : undefined,
      status,
      raw: parsed,
    };
    mockLog("payment", "verifyWebhook", `${event} valid=${valid} payment=${result.paymentId ?? "?"}`, result);
    return result;
  },

  async capture(paymentId, amount): Promise<CaptureResult> {
    mockLog("payment", "capture", `${paymentId} captured${amount != null ? ` (${amount})` : ""}`);
    return { paymentId, status: "captured", amount };
  },

  async refund(input: RefundInput): Promise<RefundResult> {
    const refundId = `rfnd_mock_${Date.now()}`;
    mockLog("payment", "refund", `${refundId}: ${input.amount} for ${input.paymentId} (${input.reason ?? "no reason"})`, input);
    return { refundId, status: "processed" };
  },
};
