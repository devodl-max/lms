"use server";
import { completeEnrolment } from "@/lib/enrolment";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { addDays } from "date-fns";
import { logActivity } from "@/lib/auth";
import { adminCtx, parseFeeStructure, randomPassword, type ActionResult } from "../../_components/p1-lib";
import { sendPasswordEmail } from "@/lib/password";
import { nextInvoiceNo, nextReceiptNo } from "@/lib/numbering";
import { notify } from "../../_components/p1-notify";

import { importRowSchema, type ImportRowResult } from "./schema";

const payloadSchema = z.object({ rows: z.array(z.object({ index: z.number().int(), row: importRowSchema })).min(1).max(100) });

/**
 * Creates students directly at the enrolment stage: auth user (random password, confirmed email) → profile →
 * application (consented, FEE_PAID) → `enrol_from_application` (enrolment id, mentor, batch group) → invoice (+ offline payment when fee_paid=yes).
 * Processes up to 100 rows per call; the client chunks larger files.
 */
export async function importStudents(input: z.infer<typeof payloadSchema>): Promise<ActionResult<{ results: ImportRowResult[] }>> {
  const parsed = payloadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payload" };
  const { user, db } = await adminCtx();
  const [{ data: programs }, { data: batches }] = await Promise.all([
    db.from("programs").select("id, code, name, fee_structure"),
    db.from("batches").select("id, program_id, intake_label, start_date"),
  ]);
  const results: ImportRowResult[] = [];

  for (const { index, row } of parsed.data.rows) {
    const res: ImportRowResult = { index, email: row.email, ok: false };
    try {
      const program = (programs ?? []).find((p) => p.code.toLowerCase() === row.program_code.toLowerCase());
      if (!program) throw new Error(`Unknown program code "${row.program_code}"`);
      const batch = (batches ?? []).find((b) => b.program_id === program.id && b.intake_label.toLowerCase() === row.batch_label.toLowerCase());
      if (!batch) throw new Error(`Unknown batch "${row.batch_label}" for ${program.code}`);

      // 1. Auth user (reuse when the email already exists).
      let userId: string | null = null;
      // Password from the admissions portal when given; otherwise a random one + a set-password email (sent below).
      const { data: created, error: cErr } = await db.auth.admin.createUser({ email: row.email, password: row.password || randomPassword(), email_confirm: true, user_metadata: { full_name: row.name } });
      const needsPasswordEmail = !!created?.user && !row.password;
      if (created?.user) userId = created.user.id;
      else {
        const { data: existing } = await db.from("profiles").select("id").eq("email", row.email).maybeSingle();
        userId = existing?.id ?? null;
        if (!userId) throw new Error(cErr?.message ?? "Could not create user");
      }
      const { data: dup } = await db.from("enrolments").select("enrolment_id").eq("student_id", userId).eq("program_id", program.id).eq("batch_id", batch.id).maybeSingle();
      if (dup) throw new Error(`Already enrolled as ${dup.enrolment_id}`);

      // 2. Profile.
      await db.from("profiles").upsert({ id: userId, email: row.email, full_name: row.name, mobile: row.mobile, dob: row.dob, gender: row.gender || null, category: row.category || null, address: row.address ? { line: row.address } : {} }, { onConflict: "id" });

      // 3. Application in FEE_PAID (consent recorded as admin-imported).
      const { data: app, error: aErr } = await db.from("applications").insert({
        program_id: program.id, batch_id: batch.id, user_id: userId, email: row.email, mobile: row.mobile,
        applicant: { full_name: row.name, dob: row.dob, gender: row.gender, category: row.category, address: row.address, source: "bulk_import" },
        status: "FEE_PAID", submitted_at: new Date().toISOString(), consent_accepted_at: new Date().toISOString(), privacy_version: "import",
        email_verified_at: new Date().toISOString(), mobile_verified_at: new Date().toISOString(),
        remarks: [{ by: user.id, at: new Date().toISOString(), text: "Created by bulk import", status: "FEE_PAID" }],
      }).select("id, tracking_id").single();
      if (aErr) throw new Error(aErr.message);

      // 4. Enrolment via DB function (enrolment id pattern, mentor, batch group, ACTIVE if batch started).
      const { data: enrId, error: eErr } = await db.rpc("enrol_from_application", { p_application_id: app.id, p_actor: user.id });
      if (eErr) throw new Error(eErr.message);
      const { data: enr } = await db.from("enrolments").select("id, enrolment_id").eq("id", enrId as string).single();

      // 5. Invoice for the first instalment (+ offline payment when fee_paid=yes).
      const fs = parseFeeStructure(program.fee_structure);
      const first = fs.instalments[0] ?? { no: 1, label: "Admission fee", amount: fs.total, due_days: 15 };
      if (first.amount > 0) {
        const paid = ["yes", "y", "true", "1", "paid"].includes(row.fee_paid);
        const { data: inv } = await db.from("invoices").insert({
          student_id: userId, application_id: app.id, enrolment_id: enr?.id ?? null, invoice_no: await nextInvoiceNo(db), description: `${program.code} ${first.label} (instalment ${first.no})`,
          line_items: [{ head: first.label, amount: first.amount, instalment_no: first.no }], amount: first.amount, due_at: addDays(new Date(), first.due_days || 15).toISOString(), status: paid ? "paid" : "due", paid_at: paid ? new Date().toISOString() : null,
        }).select("id").single();
        if (paid && inv) {
          await db.from("payments").insert({ invoice_id: inv.id, student_id: userId, gateway: "offline", amount: first.amount, status: "captured", receipt_no: await nextReceiptNo(db), payment_id: `IMPORT-${app.tracking_id}`, raw: { mode: "bulk_import", recorded_by: user.id } });
        }
      }

      await logActivity("admin.student.import_row", "enrolment", enr?.id, { email: row.email, enrolment_id: enr?.enrolment_id, program: program.code, batch: batch.intake_label });
      if (enr?.id) await completeEnrolment(enr.id); // workspace account, welcome with sign-in steps, mentor introduction
      if (needsPasswordEmail) await sendPasswordEmail(row.email, "welcome", row.name);
      res.ok = true; res.enrolment_id = enr?.enrolment_id;
    } catch (e) {
      res.error = (e as Error).message;
    }
    results.push(res);
  }

  await logActivity("admin.student.bulk_import", "enrolment", undefined, { total: results.length, ok: results.filter((r) => r.ok).length });
  revalidatePath("/admin/students");
  revalidatePath("/admin");
  return { ok: true, data: { results }, message: `${results.filter((r) => r.ok).length}/${results.length} imported` };
}
