export type PaymentGateway = "mock" | "razorpay";

export interface CreateOrderInput {
  invoiceId: string;
  /** Amount in major units (INR rupees). */
  amount: number;
  currency?: string;
  studentId: string;
  notes?: Record<string, string>;
}

export interface CheckoutInfo {
  /** Public key id for the hosted checkout (Razorpay key_id). */
  key?: string;
  orderId: string;
  /** Amount in minor units (paise) as the gateway expects. */
  amount: number;
  currency: string;
  /** Mock only: internal page that simulates a checkout. */
  mockCheckoutUrl?: string;
}

export interface CreateOrderResult {
  orderId: string;
  gateway: PaymentGateway;
  checkout: CheckoutInfo;
}

export type PaymentStatus = "created" | "authorized" | "captured" | "failed" | "refunded" | "unknown";

export interface WebhookVerification {
  valid: boolean;
  event: string;
  paymentId?: string;
  orderId?: string;
  /** Amount in major units. */
  amount?: number;
  status: PaymentStatus;
  raw?: unknown;
}

export interface CaptureResult {
  paymentId: string;
  status: PaymentStatus;
  /** Amount in major units. */
  amount?: number;
}

export interface RefundInput {
  paymentId: string;
  /** Amount in major units. */
  amount: number;
  reason?: string;
}

export interface RefundResult {
  refundId: string;
  status: "pending" | "processed" | "failed";
}

export interface PaymentAdapter {
  readonly name: PaymentGateway;
  createOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  verifyWebhook(rawBody: string, signatureHeader: string | null | undefined): Promise<WebhookVerification>;
  capture(paymentId: string, amount?: number): Promise<CaptureResult>;
  refund(input: RefundInput): Promise<RefundResult>;
}
