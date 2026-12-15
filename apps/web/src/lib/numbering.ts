import "server-only";

/**
 * Document numbers from database sequences (migrations 0011/0012): SSU/RCPT/<year>/<serial> and
 * SSU/INV/<year>/<serial>. Single source for every receipt and invoice number in the app.
 * Pass the service-role client (the functions are not executable by anon/authenticated users).
 */
/** Any Supabase client (typed or untyped); only .rpc() is used. */
type RpcClient = unknown;
type Rpc = { rpc: (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> };

async function next(db: RpcClient, fn: "next_receipt_no" | "next_invoice_no") {
  const { data, error } = await (db as Rpc).rpc(fn);
  if (error || typeof data !== "string") throw new Error(`Could not allocate a number (${fn}): ${error?.message ?? "no data"}`);
  return data;
}
export const nextReceiptNo = (db: RpcClient) => next(db, "next_receipt_no");
export const nextInvoiceNo = (db: RpcClient) => next(db, "next_invoice_no");
