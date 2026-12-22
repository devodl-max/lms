"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Dialog, DialogContent, Checkbox } from "@/components/ui/primitives";
import { createThread } from "./actions";

export function NewThread({ subjects, modules = [] }: { subjects: { id: string; code: string; name: string }[]; modules?: { id: string; title: string; order: number; subject_id: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, start] = React.useTransition();
  const [f, setF] = React.useState<{ subject_id: string; module_id: string | null; title: string; body: string; pinned: boolean }>({ subject_id: subjects[0]?.id ?? "", module_id: null, title: "", body: "", pinned: false });
  return (
    <>
      <Button variant="gold" size="sm" onClick={() => setOpen(true)} disabled={subjects.length === 0}><Plus /> New thread</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Start a discussion">
          <Field label="Subject" required><Select value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value, module_id: null })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
          <Field label="Module" hint="Counts towards the module's discussion quadrant"><Select value={f.module_id ?? ""} onChange={(e) => setF({ ...f, module_id: e.target.value || null })}><option value="">Whole subject</option>{modules.filter((m) => m.subject_id === f.subject_id).map((m) => <option key={m.id} value={m.id}>{m.order}. {m.title}</option>)}</Select></Field>
          <Field label="Title" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Message"><Textarea rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.pinned} onCheckedChange={(v) => setF({ ...f, pinned: !!v })} /> Pin to top</label>
          <Button loading={pending} disabled={f.title.length < 3} onClick={() => start(async () => { const r = await createThread(f); if (r.ok) { toast.success("Thread created"); setOpen(false); router.push(`/faculty/forums/${r.data!.id}`); } else toast.error(r.error); })}>Post</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
