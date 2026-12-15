"use client";
import * as React from "react";
import { PauseCircle, PlayCircle, LogOut, ArrowUpCircle, GraduationCap, IdCard, Mail, KeyRound, Unlock, Copy } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionDialog, ActionButton } from "../../_components/p1-action-dialog";
import { changeEnrolmentStatus, overridePromotion, reassignMentor, regenerateIdCard, provisionWorkspace, resetPasswordLink, unlockChapter } from "../actions";

export function StudentActions({ id, status, currentSemester, maxSemester, mentors, currentMentorId, chapters, idCardRef }: {
  id: string; status: string; currentSemester: number; maxSemester: number; mentors: { value: string; label: string }[]; currentMentorId: string | null; chapters: { value: string; label: string }[]; idCardRef: string | null;
}) {
  const [link, setLink] = React.useState<string | null>(null);
  const semOptions = Array.from({ length: maxSemester }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}${i + 1 === currentSemester ? " (current)" : ""}` }));
  return (
    <div className="flex flex-col gap-2">
      {status === "SUSPENDED" || status === "WITHDRAWN" ? (
        <ActionDialog label="Reactivate" icon={PlayCircle} variant="success" size="default" className="justify-start" title="Reactivate enrolment" fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} confirmLabel="Set ACTIVE" action={(v) => changeEnrolmentStatus({ id, to: "ACTIVE", reason: v.reason })} />
      ) : (
        <ActionDialog label="Suspend" icon={PauseCircle} variant="outline" size="default" className="justify-start" title="Suspend enrolment" description="The student loses LMS access until reactivated." fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} confirmLabel="Suspend" action={(v) => changeEnrolmentStatus({ id, to: "SUSPENDED", reason: v.reason })} />
      )}
      <ActionDialog label="Withdraw" icon={LogOut} variant="destructive" size="default" className="justify-start" disabled={status === "WITHDRAWN"} title="Withdraw student" fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} confirmLabel="Withdraw" action={(v) => changeEnrolmentStatus({ id, to: "WITHDRAWN", reason: v.reason })} />
      <ActionDialog label="Override promotion" icon={ArrowUpCircle} variant="gold" size="default" className="justify-start" title="Override promotion" description="Moves the student to a semester regardless of promotion rules. Recorded on the semester result." fields={[{ name: "semester", label: "Promote to", type: "select", options: semOptions, defaultValue: String(Math.min(maxSemester, currentSemester + 1)) }, { name: "reason", label: "Reason", type: "textarea", required: true }]} confirmLabel="Promote" action={(v) => overridePromotion({ id, semester: Number(v.semester), reason: v.reason })} />
      <ActionDialog label={currentMentorId ? "Reassign mentor" : "Assign mentor"} icon={GraduationCap} variant="outline" size="default" className="justify-start" title="Assign mentor" description="Load warning shows when a mentor reaches the cap (250)." fields={[{ name: "mentorId", label: "Mentor", type: "select", required: true, options: mentors.length ? mentors : [{ value: "", label: "No mentors available" }], defaultValue: currentMentorId ?? undefined }]} confirmLabel="Assign" action={(v) => reassignMentor({ id, mentorId: v.mentorId })} />
      <ActionButton label={idCardRef ? "Regenerate ID card" : "Generate ID card"} icon={IdCard} variant="outline" size="default" className="justify-start" action={() => regenerateIdCard({ id })} />
      <ActionButton label="Provision workspace email" icon={Mail} variant="outline" size="default" className="justify-start" action={() => provisionWorkspace({ id })} />
      <ActionButton label="Reset password (link)" icon={KeyRound} variant="outline" size="default" className="justify-start" action={async () => { const r = await resetPasswordLink({ id }); if (r.ok && r.data?.link) setLink(r.data.link); return r; }} />
      <ActionDialog label="Unlock chapter" icon={Unlock} variant="outline" size="default" className="justify-start" disabled={!chapters.length} title="Unlock a chapter for this student" description="Bypasses the prerequisite / quiz-pass rule for one chapter." fields={[{ name: "chapterId", label: "Chapter", type: "select", required: true, options: chapters }, { name: "reason", label: "Reason" }]} confirmLabel="Unlock" action={(v) => unlockChapter({ id, chapterId: v.chapterId, reason: v.reason })} />

      <Dialog open={!!link} onOpenChange={(o) => !o && setLink(null)}>
        <DialogContent title="Password recovery link" description="Share this one-time link with the student over a verified channel. It expires per Supabase auth settings.">
          <div className="flex gap-2">
            <Input readOnly value={link ?? ""} aria-label="Recovery link" onFocus={(e) => e.currentTarget.select()} />
            <Button type="button" variant="gold" aria-label="Copy link" onClick={async () => { await navigator.clipboard.writeText(link ?? ""); toast.success("Copied"); }}><Copy /></Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
