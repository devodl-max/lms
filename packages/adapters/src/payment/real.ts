import { createHmac, timingSafeEqual } from "node:crypto";
import { fetchJson, requireEnv } from "../env";
import type {
  CaptureResult,
  CreateOrderInput,
  CreateOrderResult,
  PaymentAdapter,
  PaymentStatus,
  RefundInput,
  RefundResult,
  WebhookVerification,
} from "./types";

const BASE = "https://api.razorpay.com/v1";

function authHeader(): string {
  const key = requireEnv("RAZORPAY_KEY_ID");
  const secret = requireEnv("RAZORPAY_KEY_SECRET");
  return "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
}

function mapStatus(s: string | undefined): PaymentStatus {
  switch (s) {
    case "created":
    case "authorized":
    case "captured":
    case "failed":
    case "refunded":
      return s;
    default:
      return "unknown";
  }
}

interface RzpOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}
interface RzpPayment {
  id: string;
  order_id?: string;
  amount: number;
  currency: string;
  status: string;
}
interface RzpRefund {
  id: string;
  status: "pending" | "processed" | "failed";
}

export const razorpayPayment: PaymentAdapter = {
  name: "razorpay",

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const currency = input.currency ?? "INR";
    const amount = Math.round(input.amount * 100);
    const order = await fetchJson<RzpOrder>(`${BASE}/orders`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({
        amount,
        currency,
        receipt: input.invoiceId.slice(0, 40),
        notes: { invoiceId: input.invoiceId, studentId: input.studentId, ...(input.notes ?? {}) },
      }),
      label: "razorpay createOrder",
    });
    return {
      orderId: order.id,
      gateway: "razorpay",
      checkout: { key: requireEnv("RAZORPAY_KEY_ID"), orderId: order.id, amount: order.amount, currency: order.currency },
    };
  },

  async verifyWebhook(rawBody, signatureHeader): Promise<WebhookVerification> {
    const secret = requireEnv("RAZORPAY_WEBHOOK_SECRET");
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const given = (signatureHeader ?? "").trim();
    const valid = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    let parsed: any = {};
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      /* ignore */
    }
    const entity = parsed?.payload?.payment?.entity ?? {};
    return {
      valid,
      event: parsed?.event ?? "unknown",
      paymentId: entity.id,
      orderId: entity.order_id,
      amount: typeof entity.amount === "number" ? entity.amount / 100 : undefined,
      status: mapStatus(entity.status),
      raw: parsed,
    };
  },

  async capture(paymentId, amount): Promise<CaptureResult> {
    // Razorpay requires the amount (minor units) on capture; look the payment up if the caller did not pass it.
    let minor = amount != null ? Math.round(amount * 100) : undefined;
    let currency = "INR";
    if (minor == null) {
      const p = await fetchJson<RzpPayment>(`${BASE}/payments/${paymentId}`, {
        headers: { Authorization: authHeader() },
        label: "razorpay getPayment",
      });
      if (p.status === "captured") return { paymentId, status: "captured", amount: p.amount / 100 };
      minor = p.amount;
      currency = p.currency;
    }
    const p = await fetchJson<RzpPayment>(`${BASE}/payments/${paymentId}/capture`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ amount: minor, currency }),
      label: "razorpay capture",
    });
    return { paymentId: p.id, status: mapStatus(p.status), amount: p.amount / 100 };
  },

  async refund(input: RefundInput): Promise<RefundResult> {
    const r = await fetchJson<RzpRefund>(`${BASE}/payments/${input.paymentId}/refund`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Math.round(input.amount * 100), notes: { reason: input.reason ?? "" } }),
      label: "razorpay refund",
    });
    return { refundId: r.id, status: r.status };
  },
};
