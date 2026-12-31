import { notFound, redirect } from "next/navigation";
import { CalendarClock, LockKeyhole } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ensureAttempt, examTitle, loadExam } from "@/lib/exam/attempt-server";
import { isProctoringSimulated, proctoringVendor } from "@/lib/exam/proctoring";
import { loadReferencePhoto } from "@/lib/exam/reference-photo";
import { entryState, examOpensAt } from "@/lib/exam/time";
import { fmtDateTime } from "@/lib/utils";
import { EmptyState, LinkButton } from "@/components/ui/blocks";
import { ChecksWizard } from "./checks-wizard";
import type { IdentityCheck } from "@/lib/exam/types";

export const dynamic = "force-dynamic";

export default async function ChecksPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  const user = await requireRole("student");
  const exam = await loadExam(examId);
  if (!exam) notFound();

  const state = entryState(exam);
  if (state !== "open") {
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState
          icon={state === "upcoming" ? CalendarClock : LockKeyhole}
          title={state === "disabled" ? "This exam has not been enabled yet" : state === "upcoming" ? "The exam room is not open yet" : "This exam window has closed"}
          description={state === "disabled" ? `${examTitle(exam)} opens only after the examination cell enables it. Check again at the scheduled time.` : state === "upcoming" ? `${examTitle(exam)} opens for checks at ${fmtDateTime(examOpensAt(exam))} (exam starts ${fmtDateTime(exam.starts_at)}).` : `${examTitle(exam)} ended at ${fmtDateTime(exam.ends_at)} (grace ${exam.grace_minutes ?? 0} min).`}
          action={<LinkButton href="/student/exams" variant="outline">Back to my exams</LinkButton>}
        />
      </div>
    );
  }

  const { attempt, reason } = await ensureAttempt(exam, user.id);
  if (!attempt) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState icon={LockKeyhole} title="You are not registered for this exam" description={reason === "unregistered" ? "Register during the registration window from the Exams page, then come back here." : "Could not open the attempt."} action={<LinkButton href="/student/exams" variant="outline">Back to my exams</LinkButton>} />
      </div>
    );
  }
  if (["submitted", "terminated", "auto_submitted"].includes(attempt.status)) redirect(`/exam/${examId}/done`);
  if (attempt.status === "in_progress" && attempt.started_at) redirect(`/exam/${examId}/room`);

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("aadhaar_verified, photo_url").eq("id", user.id).maybeSingle();
  const identity = (attempt.identity_check ?? {}) as IdentityCheck;
  const vendor = proctoringVendor();
  const reference = vendor === "inapp" ? await loadReferencePhoto(user.id) : null;

  return (
    <ChecksWizard
      exam={{ id: exam.id, title: examTitle(exam), startsAt: exam.starts_at, endsAt: exam.ends_at, durationMinutes: exam.duration_minutes, graceMinutes: exam.grace_minutes ?? 0, maxMarks: Number(exam.max_marks ?? 70), config: (exam.proctoring_config ?? {}) as Record<string, unknown> }}
      attemptId={attempt.id}
      aadhaarVerified={!!profile?.aadhaar_verified}
      studentName={user.full_name}
      initialIdentity={identity}
      serverNow={new Date().toISOString()}
      simulateCamera={isProctoringSimulated()}
      inapp={vendor === "inapp"}
      reference={reference}
    />
  );
}
