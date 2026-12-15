import { z } from "zod";

export const importRowSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  mobile: z.string().trim().regex(/^\+?\d{10,13}$/, "Mobile must be 10-13 digits"),
  program_code: z.string().trim().min(1),
  batch_label: z.string().trim().min(1),
  dob: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "DOB must be YYYY-MM-DD"),
  gender: z.string().trim().optional().default(""),
  category: z.string().trim().optional().default(""),
  fee_paid: z.string().trim().toLowerCase().optional().default("no"),
  address: z.string().trim().optional().default(""),
  /** Optional initial password from the admissions portal; when empty the learner gets a set-password email. */
  password: z.string().optional().default("").refine((v) => v === "" || (v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)), "Password needs 8+ characters with a letter and a digit"),
});
export type ImportRow = z.infer<typeof importRowSchema>;
export type ImportRowResult = { index: number; email: string; ok: boolean; enrolment_id?: string; error?: string };
