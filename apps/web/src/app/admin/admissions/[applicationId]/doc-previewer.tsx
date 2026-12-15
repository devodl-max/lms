"use client";
import * as React from "react";
import Image from "next/image";
import { FileText, ImageIcon, File, Check, X, RefreshCcw, ExternalLink } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, titleCase, fmtDateTime } from "@/lib/utils";
import { ActionDialog, ActionButton } from "../../_components/p1-action-dialog";
import { verifyDocument } from "../actions";

export type DocItem = { id: string; type: string; file_ref: string; url: string | null; kind: "pdf" | "image" | "other"; status: string; remark: string | null; updated_at: string };

/** Split view: document list with per-document verification, inline image/PDF preview on the right. */
export function DocPreviewer({ docs }: { docs: DocItem[] }) {
  const [activeId, setActiveId] = React.useState(docs[0]?.id);
  const active = docs.find((d) => d.id === activeId) ?? docs[0];

  return (
    <div className="grid gap-4 md:grid-cols-5">
      <ul className="space-y-2 md:col-span-2">
        {docs.map((d) => {
          const Icon = d.kind === "pdf" ? FileText : d.kind === "image" ? ImageIcon : File;
          return (
            <li key={d.id} className={cn("rounded-xl border bg-card p-3 transition-colors", active?.id === d.id ? "border-primary ring-2 ring-primary/20" : "hover:bg-muted/40")}>
              <button type="button" onClick={() => setActiveId(d.id)} className="flex w-full items-center gap-2 text-left">
                <Icon className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{titleCase(d.type)}</span>
                <StatusBadge status={d.status} />
              </button>
              {d.remark ? <div className="mt-1 text-xs text-muted-foreground">Remark: {d.remark}</div> : null}
              <div className="mt-2 flex flex-wrap gap-1">
                <ActionButton label="Accept" icon={Check} variant="success" size="sm" disabled={d.status === "accepted"} action={() => verifyDocument({ docId: d.id, status: "accepted", remark: "" })} />
                <ActionDialog label="Reject" icon={X} variant="destructive" size="sm" title={`Reject ${titleCase(d.type)}`} fields={[{ name: "remark", label: "Remark", type: "textarea", required: true, placeholder: "Why is this document not acceptable?" }]} confirmLabel="Reject" action={(v) => verifyDocument({ docId: d.id, status: "rejected", remark: v.remark })} />
                <ActionDialog label="Re-upload" icon={RefreshCcw} variant="outline" size="sm" title={`Request re-upload of ${titleCase(d.type)}`} description="The applicant is notified by dashboard, email and SMS with your remark." fields={[{ name: "remark", label: "What should they fix?", type: "textarea", required: true }]} confirmLabel="Send request" action={(v) => verifyDocument({ docId: d.id, status: "reupload_requested", remark: v.remark })} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="md:col-span-3">
        <div className="ssu-card overflow-hidden">
          <div className="flex items-center justify-between border-b px-3 py-2 text-sm">
            <span className="font-medium">{active ? titleCase(active.type) : "Preview"}</span>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {active ? <span>{fmtDateTime(active.updated_at)}</span> : null}
              {active?.url ? <Button asChild size="sm" variant="ghost"><a href={active.url} target="_blank" rel="noreferrer" aria-label="Open in new tab"><ExternalLink /> Open</a></Button> : null}
            </div>
          </div>
          <div className="flex min-h-[420px] items-center justify-center bg-muted/40">
            {!active?.url ? (
              <p className="p-6 text-sm text-muted-foreground">Preview unavailable (file missing or signed URL failed).</p>
            ) : active.kind === "image" ? (
              <div className="relative h-[520px] w-full"><Image src={active.url} alt={active.type} fill className="object-contain" unoptimized /></div>
            ) : active.kind === "pdf" ? (
              <iframe src={active.url} title={active.type} className="h-[560px] w-full" />
            ) : (
              <div className="p-6 text-center text-sm text-muted-foreground">
                <File className="mx-auto mb-2 h-8 w-8" />
                No inline preview for this file type.<br />
                <a href={active.url} target="_blank" rel="noreferrer" className="text-primary underline">Download {active.file_ref.split("/").pop()}</a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
