"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/** Re-upload a document from the public tracker / applicant portal (posts to /api/apply/upload). */
export function ReuploadButton({ trackingId, type, label, className }: { trackingId: string; type: string; label: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  async function onFile(file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("trackingId", trackingId); fd.set("type", type); fd.set("file", file);
      const res = await fetch("/api/apply/upload", { method: "POST", body: fd });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Upload failed");
      toast.success(`${label} re-uploaded`);
      router.refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <label className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-white hover:bg-maroon-dark", busy && "opacity-60", className)}>
      <Upload className="h-3.5 w-3.5" /> {busy ? "Uploading…" : "Re-upload"}
      <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} aria-label={`Re-upload ${label}`} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}
