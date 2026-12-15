import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Wallet, CheckCircle2, XCircle, Download, IdCard, ArrowRight, LogIn, ShieldCheck, Lock } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";
import { loadOrder } from "@/lib/fees-lite";
import { canViewTracking } from "@/lib/apply";
import { inr, fmtDateTime } from "@/lib/utils";
import { completeMockPayment, failMockPayment } from "./actions";

export const metadata: Metadata = { title: "Checkout" };

/** Mock gateway checkout page. Real gateways redirect to their hosted checkout instead (see ASSUMPTIONS). */
export default async function PayPage({ params, searchParams }: PageProps<"/pay/[orderId]">) {
  const { orderId } = await params;
  const sp = await searchParams;
  const view = await loadOrder(orderId);
  if (!view) redirect("/apply/status?error=nomatch");
  if (view.application && !(await canViewTracking(view.application.tracking_id, view.application))) redirect(`/apply/status?error=verify&tid=${encodeURIComponent(view.application.tracking_id)}`);
  const { payment, invoice, application, program, enrolment } = view;
  const applicant = (application?.applicant ?? {}) as { full_name?: string };
  const done = sp.done === "1" || payment.status === "captured";
  const failed = typeof sp.failed === "string" ? sp.failed : "";
  const lines = (Array.isArray(invoice.line_items) ? invoice.line_items : []) as { name: string; amount: number }[];
  const trackerHref = application ? `/apply/status/${application.tracking_id}` : "/applicant";

  return (
    <PublicShell>
      <div className="mx-auto max-w-xl">
        <div className="overflow-hidden rounded-3xl border bg-card shadow-lg">
          <div className="ssu-gradient p-5 text-white">
            <div className="flex items-center justify-between"><Logo variant="light" size={36} href={null} /><span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs"><Lock className="h-3.5 w-3.5" /> {payment.gateway === "mock" ? "Mock gateway" : payment.gateway}</span></div>
            <div className="mt-4 text-xs uppercase tracking-wide text-white/70">Amount payable</div>
            <div className="font-display text-4xl font-semibold">{inr(payment.amount)}</div>
            <div className="mt-1 text-sm text-white/80">{invoice.description ?? "Admission fee"} · Invoice {invoice.invoice_no}</div>
          </div>
          <div className="p-5">
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <div><div className="text-xs text-muted-foreground">Payer</div><div className="font-semibold">{applicant.full_name ?? "—"}</div></div>
              <div><div className="text-xs text-muted-foreground">Programme</div><div className="font-semibold">{program ? `Online ${program.code}` : "—"}</div></div>
              <div><div className="text-xs text-muted-foreground">Order</div><div className="font-mono text-xs">{orderId}</div></div>
              <div><div className="text-xs text-muted-foreground">Created</div><div>{fmtDateTime(payment.created_at)}</div></div>
            </div>
            {lines.length ? <ul className="mt-4 divide-y rounded-xl border text-sm">{lines.map((l) => <li key={l.name} className="flex justify-between px-3 py-1.5"><span>{l.name}</span><span className="font-semibold">{inr(l.amount)}</span></li>)}</ul> : null}

            {done ? (
              <div className="mt-5 rounded-2xl border border-green/40 bg-green/5 p-5 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-green" />
                <div className="mt-2 font-display text-xl font-semibold">Payment successful</div>
                <div className="text-sm text-muted-foreground">Receipt {payment.receipt_no ?? "generating…"}</div>
                {enrolment ? <div className="mt-3 rounded-xl bg-card p-3 text-sm">Your enrolment ID<br /><span className="font-mono text-lg font-bold text-maroon">{enrolment.enrolment_id}</span></div> : null}
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Button asChild variant="outline"><a href={`/api/receipts/${payment.id}`} target="_blank" rel="noreferrer"><Download /> Receipt (PDF)</a></Button>
                  {enrolment ? <Button asChild variant="outline"><a href={`/api/idcard/${enrolment.id}`} target="_blank" rel="noreferrer"><IdCard /> ID card (PDF)</a></Button> : null}
                  <Button asChild className="sm:col-span-2"><Link href={trackerHref}>Back to application tracker <ArrowRight /></Link></Button>
                  <Button asChild variant="gold" className="sm:col-span-2"><Link href="/login?tab=applicant"><LogIn /> Sign in to start learning</Link></Button>
                </div>
              </div>
            ) : (
              <div className="mt-5">
                {failed ? <div className="mb-3 flex items-center gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"><XCircle className="h-5 w-5" /> {failed}</div> : null}
                {payment.status === "failed" ? <p className="mb-3 text-sm text-muted-foreground">This order failed. Go back to the tracker and tap <strong>Pay now</strong> to create a new order.</p> : null}
                {payment.status === "created" ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <form action={completeMockPayment}><input type="hidden" name="orderId" value={orderId} /><Button type="submit" variant="success" size="lg" className="w-full"><Wallet /> Pay {inr(payment.amount)} (mock success)</Button></form>
                    <form action={failMockPayment}><input type="hidden" name="orderId" value={orderId} /><Button type="submit" variant="outline" size="lg" className="w-full"><XCircle /> Simulate failure</Button></form>
                  </div>
                ) : (
                  <Button asChild className="w-full"><Link href={trackerHref}>Back to tracker</Link></Button>
                )}
                <p className="mt-3 flex items-center justify-center gap-1 text-center text-[11px] text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" /> Mock checkout: no money moves. Set ADAPTER_PAYMENT=razorpay for the hosted gateway.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
