import { adapterName } from "../env";
import { mockPayment } from "./mock";
import { razorpayPayment } from "./real";
import type { PaymentAdapter } from "./types";

export * from "./types";
export { mockPayment, signMockWebhook, buildMockWebhookBody, MOCK_WEBHOOK_SECRET } from "./mock";
export { razorpayPayment } from "./real";

export function resolvePayment(): PaymentAdapter {
  return adapterName("ADAPTER_PAYMENT", ["mock", "razorpay"] as const, "mock") === "razorpay"
    ? razorpayPayment
    : mockPayment;
}
