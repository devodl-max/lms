"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, notifyUsers, ok, type ActionResult } from "../_components/p2-lib";
import { parseFeeStructure } from "../_components/p1-lib";
import { nextInvoiceNo } from "@/lib/numbering";
import type { Json } from "@/lib/db/types";

const BILLABLE = ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"] as const;

const schema = z.object({ batch_id: z.string().uuid("Choose a batch"), instalment_no: z.coerce.number().int().min(1), due_at: z.string().min(8, "Choose a due date") });

/**
 * Raise one fee instalment (from the programme fee structure) for every billable student in a batch.
 * Idempotent: students who already have a non-cancelled invoice for that instalment are skipped.
 */
export async function raiseInstalmentForBatch(fd: FormData): Promise<ActionResult> {
  const p = schema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid input");
  const { admin } = await adminCtx();
  const { data: batch } = await admin.from("batches").select("id, intake_label, program:programs(id, code, fee_structure)").eq("id", p.data.batch_id).maybeSingle();
  const program = batch?.program as { id: string; code: string; fee_structure: unknown } | null;
  if (!batch || !program) return fail("Batch not found");
  const inst = parseFeeStructure(program.fee_structure).instalments.find((i) => i.no === p.data.instalment_no);
  if (!inst || inst.amount <= 0) return fail(`Instalment ${p.data.instalment_no} is not defined in the ${program.code} fee structure`);

  const marker = `(instalment ${inst.no})`;
  const { data: enrolments } = await admin.from("enrolments").select("id, student_id").eq("batch_id", batch.id).in("status", [...BILLABLE]);
  const list = enrolments ?? [];
  if (!list.length) return fail("No billable students in this batch");
  // Already invoiced = a non-cancelled invoice that names this instalment by marker, label, or line-item number
  // (seeded and admission invoices use the label, e.g. "MBA Semester 2 fee", with fee_head_instalment in line items).
  const { data: existing } = await admin.from("invoices").select("student_id, description, line_items").in("student_id", list.map((e) => e.student_id)).neq("status", "cancelled");
  const label = inst.label.toLowerCase();
  const isThisInstalment = (x: { description: string | null; line_items: unknown }) => {
    const d = (x.description ?? "").toLowerCase();
    const items = Array.isArray(x.line_items) ? (x.line_items as Record<string, unknown>[]) : [];
    return d.includes(marker) || d.includes(label) || items.some((li) => Number(li.fee_head_instalment ?? li.instalment_no) === inst.no);
  };
  const already = new Set((existing ?? []).filter(isThisInstalment).map((x) => x.student_id));
  const todo = list.filter((e) => !already.has(e.student_id));

  const due = new Date(p.data.due_at + "T23:59:59+05:30").toISOString();
  const created: string[] = [];
  for (const e of todo) {
    const invoice_no = await nextInvoiceNo(admin);
    const { error } = await admin.from("invoices").insert({ student_id: e.student_id, enrolment_id: e.id, invoice_no, description: `${program.code} ${inst.label} ${marker}`, line_items: [{ label: inst.label, amount: inst.amount, instalment_no: inst.no }] as unknown as Json, amount: inst.amount, due_at: due, status: "due" });
    if (!error) created.push(e.student_id);
  }
  if (created.length) await notifyUsers(admin, created, "fee_due", { amount: inst.amount.toLocaleString("en-IN"), due: new Date(due).toLocaleDateString("en-IN") }, { link: "/student/fees" });
  await audit("admin.invoice.batch_instalment", "batch", batch.id, { instalment: inst.no, created: created.length, skipped: already.size, amount: inst.amount });
  revalidatePath("/admin/fees");
  return ok(`${created.length} invoice(s) raised for ${program.code} ${batch.intake_label} — ${inst.label}${already.size ? ` · ${already.size} already invoiced` : ""}`, { created: created.length, skipped: already.size });
}
