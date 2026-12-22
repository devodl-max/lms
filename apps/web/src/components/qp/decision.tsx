"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";

/** Approve, or send back with remarks. Used by the evaluator and the super admin. */
export function PaperDecision({ action, approveLabel }: { action: (approve: boolean, remarks: string) => Promise<{ ok: boolean; error?: string }>; approveLabel: string }) {
  const router = useRouter();
  const [remarks, setRemarks] = React.useState("");
  const [pending, start] = React.useTransition();
  const go = (approve: boolean) => start(async () => {
    const r = await action(approve, remarks);
    if (r.ok) { toast.success(approve ? "Approved" : "Sent back to the teacher"); setRemarks(""); router.refresh(); } else toast.error(r.error ?? "Something went wrong");
  });
  return (
    <div className="ssu-card space-y-3 p-4" data-testid="paper-decision">
      <Field label="Remarks" hint="Needed when you send it back"><Textarea rows={3} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Q4 is outside the syllabus" /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="success" loading={pending} onClick={() => go(true)}><Check /> {approveLabel}</Button>
        <Button variant="outline" loading={pending} disabled={remarks.trim().length < 5} onClick={() => go(false)}><Undo2 /> Send back</Button>
      </div>
    </div>
  );
}
