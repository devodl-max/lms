"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, Eye, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Field } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/primitives";
import { addIncidentNote, terminateAttempt } from "../actions";

export function NoteButton({ attemptId, size = "sm", onDone }: { attemptId: string; size?: "sm" | "default"; onDone?: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [pending, start] = React.useTransition();
  const router = useRouter();
  return (
    <>
      <Button variant="outline" size={size} onClick={() => setOpen(true)}><NotebookPen /> Note</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Add incident note" description="Notes are appended to the proctoring session and visible to the examination cell.">
          <Field label="Note" required>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="e.g. Student looked away repeatedly at 00:42; warned via chat." />
          </Field>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button
              loading={pending}
              disabled={note.trim().length < 3}
              onClick={() =>
                start(async () => {
                  const r = await addIncidentNote({ attemptId, note });
                  if (!r.ok) { toast.error(r.error); return; }
                  toast.success("Note added");
                  setNote("");
                  setOpen(false);
                  onDone?.();
                  router.refresh();
                })
              }
            >
              Save note
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function TerminateButton({ attemptId, code, size = "sm", disabled, onDone }: { attemptId: string; code: string; size?: "sm" | "default"; disabled?: boolean; onDone?: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [pending, start] = React.useTransition();
  const router = useRouter();
  return (
    <>
      <Button variant="destructive" size={size} disabled={disabled} onClick={() => setOpen(true)}><Ban /> Terminate</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Terminate attempt ${code}?`} description="The student's exam ends immediately; answers saved so far are kept. This is logged and cannot be undone.">
          <Field label="Reason" required hint="Shown to the examination cell and recorded in the audit log.">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="e.g. Second person visible in frame for over two minutes despite warning." />
          </Field>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button
              variant="destructive"
              loading={pending}
              disabled={reason.trim().length < 5}
              onClick={() =>
                start(async () => {
                  const r = await terminateAttempt({ attemptId, reason });
                  if (!r.ok) { toast.error(r.error); return; }
                  toast.success(`Attempt ${code} terminated`);
                  setOpen(false);
                  onDone?.();
                  router.refresh();
                })
              }
            >
              <Ban /> Terminate now
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ViewButton({ attemptId, size = "sm" }: { attemptId: string; size?: "sm" | "default" }) {
  return (
    <Button asChild variant="secondary" size={size}>
      <Link href={`/proctor/attempts/${attemptId}`}><Eye /> View</Link>
    </Button>
  );
}
