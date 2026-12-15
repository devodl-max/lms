import Link from "next/link";
import { notFound } from "next/navigation";
import { CreditCard, ShieldCheck, XCircle, CheckCircle2, Lock } from "lucide-react";
import { loadOrder } from "@/lib/fees-lite";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/brand/logo";
import { inr, fmtDate } from "@/lib/utils";
import { getStudentContext } from "../../_lib/data";
import { SubmitButton } from "../../_components/submit-button";
import { completeCheckout } from "./actions";

/** Mock payment gateway page: stands in for Razorpay checkout so the fee flow runs end to end without credentials. */
export default async function MockCheckoutPage({ searchParams }: PageProps<"/student/fees/mock-checkout">) {
  const sp = await searchParams;
  const orderId = typeof sp.order === "string" ? sp.order : "";
  const failed = sp.failed === "1";
  const { user } = await getStudentContext();
  if (!orderId) notFound();
  const order = await loadOrder(orderId);
  if (!order || order.payment.student_id !== user.id) notFound();
  const paid = order.payment.status === "captured";
  const items = Array.isArray(order.invoice.line_items) ? (order.invoice.line_items as { label?: string; name?: string; amount?: number }[]) : [];

  return (
    <div className="mx-auto max-w-lg py-4">
      <Card className="overflow-hidden">
        <div className="ssu-gradient flex items-center justify-between px-5 py-4 text-white">
          <Logo variant="light" size={36} href={null} />
          <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold"><Lock className="h-3.5 w-3.5" /> Secure checkout</span>
        </div>
        <CardContent className="space-y-5 pt-5">
          <div className="flex items-center gap-3 rounded-xl border border-gold/50 bg-gold/10 px-3 py-2 text-xs">
            <ShieldCheck className="h-5 w-5 shrink-0 text-maroon" />
            Test gateway. No money moves. Production uses Razorpay with the same webhook flow.
          </div>
          <div className="text-center">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">Amount payable</div>
            <div className="font-display text-4xl font-semibold text-maroon">{inr(order.payment.amount)}</div>
            <div className="mt-1 text-sm text-muted-foreground">{order.invoice.description ?? order.invoice.invoice_no}</div>
          </div>
          {items.length ? (
            <ul className="divide-y rounded-xl border text-sm">
              {items.map((it, i) => (
                <li key={i} className="flex justify-between px-3 py-2"><span>{it.label ?? it.name ?? "Fee"}</span><span className="font-medium">{inr(it.amount)}</span></li>
              ))}
            </ul>
          ) : null}
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <dt className="text-muted-foreground">Invoice</dt><dd className="text-right font-mono">{order.invoice.invoice_no}</dd>
            <dt className="text-muted-foreground">Order</dt><dd className="truncate text-right font-mono">{orderId}</dd>
            <dt className="text-muted-foreground">Due</dt><dd className="text-right">{fmtDate(order.invoice.due_at)}</dd>
          </dl>
          {failed ? <p className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"><XCircle className="h-4 w-4" /> Payment failed. You can try again.</p> : null}
          {paid ? (
            <div className="space-y-3 text-center">
              <p className="flex items-center justify-center gap-2 text-green"><CheckCircle2 className="h-5 w-5" /> Already paid · receipt {order.payment.receipt_no}</p>
              <Link href="/student/fees" className="text-sm text-primary underline">Back to fees</Link>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <form action={completeCheckout}>
                <input type="hidden" name="order_id" value={orderId} />
                <input type="hidden" name="outcome" value="captured" />
                <SubmitButton size="lg" variant="success" className="w-full"><CreditCard /> Pay {inr(order.payment.amount)}</SubmitButton>
              </form>
              <form action={completeCheckout}>
                <input type="hidden" name="order_id" value={orderId} />
                <input type="hidden" name="outcome" value="failed" />
                <SubmitButton size="lg" variant="outline" className="w-full">Simulate failure</SubmitButton>
              </form>
            </div>
          )}
          <p className="text-center text-xs text-muted-foreground"><Link href="/student/fees" className="underline">Cancel and return to fees</Link></p>
        </CardContent>
      </Card>
    </div>
  );
}
