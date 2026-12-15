import "server-only";

/** Refund statuses that hold part of a payment (rejected refunds release it). */
export const OPEN_REFUND_STATUSES = ["requested", "approved", "processing", "processed"] as const;

type Db = { from: (t: "payments" | "refunds") => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Amount of a payment that can still be refunded: paid amount minus every open or processed refund
 * (optionally excluding one refund, e.g. the one being approved). Never negative.
 */
export async function refundableBalance(db: Db, paymentId: string, excludeRefundId?: string): Promise<{ paid: number; held: number; refundable: number }> {
  const { data: pay } = await db.from("payments").select("amount").eq("id", paymentId).maybeSingle();
  const { data: rows } = await db.from("refunds").select("id, amount, status").eq("payment_id", paymentId).in("status", OPEN_REFUND_STATUSES as unknown as string[]);
  const paid = Number(pay?.amount ?? 0);
  const held = ((rows ?? []) as { id: string; amount: number }[]).filter((r) => r.id !== excludeRefundId).reduce((s, r) => s + Number(r.amount), 0);
  return { paid, held, refundable: Math.max(0, Math.round((paid - held) * 100) / 100) };
}
