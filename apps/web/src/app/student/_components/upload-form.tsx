"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Upload, FileText, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea, Field, Input } from "@/components/ui/input";
import { submitAssignment } from "@/app/student/assignments/[assignmentId]/actions";

/** Assignment submission: uploads the file to Storage via /api/student/upload, then records the submission. */
export function AssignmentUploadForm({ assignmentId, attemptNo, latePenalty }: { assignmentId: string; attemptNo: number; latePenalty?: number | null }) {
  const router = useRouter();
  const [file, setFile] = React.useState<File | null>(null);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file && !text.trim()) return toast.error("Upload a file or write an answer.");
    setBusy(true);
    try {
      let fileRef: string | null = null;
      if (file) {
        setProgress("Uploading file…");
        const fd = new FormData();
        fd.set("file", file);
        fd.set("assignment_id", assignmentId);
        fd.set("attempt_no", String(attemptNo));
        const res = await fetch("/api/student/upload", { method: "POST", body: fd });
        const json = (await res.json()) as { path?: string; error?: string };
        if (!res.ok || !json.path) throw new Error(json.error ?? "Upload failed");
        fileRef = json.path;
      }
      setProgress("Recording submission…");
      const r = await submitAssignment({ assignmentId, fileRef, text });
      if (!r.ok) throw new Error(r.error ?? "Submission failed");
      toast.success(`Submitted (attempt ${r.attemptNo}). Similarity check: done.`);
      setFile(null);
      setText("");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Upload file" hint="PDF, DOC/DOCX, PPT, ZIP or images up to 50 MB.">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed bg-muted/40 px-4 py-8 text-center text-sm hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
          {file ? <FileText className="h-8 w-8 text-primary" /> : <Upload className="h-8 w-8 text-muted-foreground" />}
          <span className="font-medium">{file ? file.name : "Tap to choose a file"}</span>
          {file ? <span className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</span> : null}
          <Input type="file" className="sr-only" aria-label="Choose file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.png,.jpg,.jpeg,.txt,.xlsx,.csv" />
        </label>
      </Field>
      <Field label="Or write your answer">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="Type your answer here…" maxLength={20000} />
      </Field>
      {latePenalty ? <p className="rounded-lg bg-gold/15 px-3 py-2 text-xs">This submission is late: a {latePenalty}% penalty applies.</p> : null}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{progress ?? `Attempt ${attemptNo}`}</span>
        <Button type="submit" loading={busy}><Send /> Submit</Button>
      </div>
    </form>
  );
}
