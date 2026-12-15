"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getAdapters } from "@/lib/adapters-safe";
import type { Json } from "@/lib/db/types";
import { getStudentContext, tryAdmin, notify, adminUserIds } from "../_lib/data";
import { refundableBalance } from "@/lib/refunds";

/** Pay now: create (or reuse) a gateway order for a due invoice and go to checkout. */
export async function payInvoice(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  const invoiceId = String(formData.get("invoice_id") ?? "");
  if (readOnly || !invoiceId) redirect("/student/fees?error=readonly");
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices").select("*").eq("id", invoiceId).eq("student_id", user.id).maybeSingle();
  if (!inv || !["due", "overdue"].includes(inv.status)) redirect("/student/fees?error=notdue");
  const admin = tryAdmin();
  if (!admin) redirect("/student/fees?error=config");
  const { data: open } = await admin.from("payments").select("order_id").eq("invoice_id", inv.id).eq("status", "created").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (open?.order_id) redirect(`/student/fees/mock-checkout?order=${encodeURIComponent(open.order_id)}`);
  const adapters = await getAdapters();
  let order;
  try {
    order = await adapters.payment.createOrder({ invoiceId: inv.id, amount: Number(inv.amount), currency: "INR", studentId: user.id, notes: { invoice_no: inv.invoice_no } });
  } catch {
    redirect("/student/fees?error=gateway");
  }
  await admin.from("payments").insert({ invoice_id: inv.id, student_id: user.id, gateway: order.gateway, order_id: order.orderId, amount: Number(inv.amount), status: "created", raw: { checkout: order.checkout } as unknown as Json });
  await logActivity("fee.order_created", "invoice", inv.id, { order_id: order.orderId, amount: inv.amount });
  revalidatePath("/student/fees");
  redirect(`/student/fees/mock-checkout?order=${encodeURIComponent(order.orderId)}`);
}

/** Refund request → refunds row 'requested' (RLS: student may insert own) + admin notification. */
export async function requestRefund(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) redirect("/student/fees?error=readonly");
  const paymentId = String(formData.get("payment_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  const amountRaw = Number(formData.get("amount") ?? 0);
  if (!paymentId) redirect("/student/fees?error=refund_invalid");
  if (reason.length < 5) redirect("/student/fees?error=refund_reason");
  const supabase = await createClient();
  const { data: p } = await supabase.from("payments").select("id, amount, status").eq("id", paymentId).eq("student_id", user.id).maybeSingle();
  if (!p || p.status !== "captured") redirect("/student/fees?error=refund_invalid");
  const { data: existing } = await supabase.from("refunds").select("id").eq("payment_id", p.id).in("status", ["requested", "approved", "processing"]).limit(1);
  if (existing?.length) redirect("/student/fees?error=refund_open");
  const admin = tryAdmin();
  const bal = admin ? await refundableBalance(admin, p.id) : { refundable: Number(p.amount) };
  if (bal.refundable <= 0) redirect("/student/fees?error=refund_none");
  const amount = amountRaw > 0 && amountRaw <= bal.refundable ? amountRaw : bal.refundable;
  const { data: r } = await supabase.from("refunds").insert({ payment_id: p.id, student_id: user.id, amount, reason, status: "requested" }).select("id").single();
  await logActivity("fee.refund_requested", "refund", r?.id, { payment_id: p.id, amount });
  await notify(await adminUserIds(), { type: "refund_request", title: `Refund request · ${user.full_name}`, body: `${reason} (₹${amount})`, link: "/admin/fees/refunds", payload: { payment_id: p.id, student_id: user.id } });
  revalidatePath("/student/fees");
  redirect("/student/fees?refund=1");
}
