import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ExamShell } from "./_components/exam-shell";

export const metadata: Metadata = { title: "Exam room", robots: { index: false } };

/** Distraction-free exam layout: no sidebar, minimal header (logo, exam name, timer, student, proctoring status). */
export default async function ExamLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("student");
  return <ExamShell studentName={user.full_name}>{children}</ExamShell>;
}
