"use client";
import * as React from "react";
import Link from "next/link";
import { Mail, Phone, Fingerprint, CheckCheck, XCircle, ExternalLink } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/primitives";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { fmtDateTime } from "@/lib/utils";
import { MiniBar, Pill } from "../_components/p1-ui";
import { ActionDialog } from "../_components/p1-action-dialog";
import { bulkTransitionApplications } from "./actions";

export type AdmissionRow = {
  id: string; tracking_id: string; name: string; email: string | null; mobile: string | null; program: string; batch: string; status: string; submitted_at: string | null;
  docs_total: number; docs_accepted: number; email_verified: boolean; mobile_verified: boolean; aadhaar_verified: boolean;
};

export function AdmissionsTable({ rows }: { rows: AdmissionRow[] }) {
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const allChecked = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggleAll = (v: boolean) => setSel(v ? new Set(rows.map((r) => r.id)) : new Set());
  const toggle = (id: string, v: boolean) => setSel((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n; });
  const ids = Array.from(sel);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{ids.length ? <b>{ids.length} selected</b> : "Select rows for bulk actions"}</span>
        <ActionDialog
          label="Bulk shortlist" icon={CheckCheck} variant="success" disabled={!ids.length}
          title={`Shortlist ${ids.length} application(s)`} description="Each applicant is moved to SHORTLISTED, a first-instalment invoice is raised and dashboard/email/SMS notifications are sent."
          fields={[{ name: "remark", label: "Remark (optional)", type: "textarea", placeholder: "e.g. Eligible as per merit list" }]}
          confirmLabel="Shortlist"
          action={async (v) => { const r = await bulkTransitionApplications({ ids, to: "SHORTLISTED", remark: v.remark ?? "" }); if (r.ok) setSel(new Set()); return r; }}
        />
        <ActionDialog
          label="Bulk reject" icon={XCircle} variant="destructive" disabled={!ids.length}
          title={`Reject ${ids.length} application(s)`} description="Applicants are notified with your remark."
          fields={[{ name: "remark", label: "Reason", type: "textarea", required: true, placeholder: "e.g. Does not meet eligibility" }]}
          confirmLabel="Reject"
          action={async (v) => { const r = await bulkTransitionApplications({ ids, to: "REJECTED", remark: v.remark ?? "" }); if (r.ok) setSel(new Set()); return r; }}
        />
      </div>
      <Table>
        <THead>
          <TR>
            <TH className="w-8"><Checkbox aria-label="Select all" checked={allChecked} onCheckedChange={(v) => toggleAll(v === true)} /></TH>
            <TH>Tracking ID</TH>
            <TH>Applicant</TH>
            <TH>Program / Batch</TH>
            <TH>Status</TH>
            <TH>Submitted</TH>
            <TH>Docs</TH>
            <TH>Verified</TH>
            <TH className="text-right">Open</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.id} className={sel.has(r.id) ? "bg-gold/10" : undefined}>
              <TD><Checkbox aria-label={`Select ${r.tracking_id}`} checked={sel.has(r.id)} onCheckedChange={(v) => toggle(r.id, v === true)} /></TD>
              <TD className="font-mono text-xs"><Link href={`/admin/admissions/${r.id}`} className="text-primary hover:underline">{r.tracking_id}</Link></TD>
              <TD>
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">{r.email ?? "—"}</div>
              </TD>
              <TD><div className="font-semibold">{r.program}</div><div className="text-xs text-muted-foreground">{r.batch}</div></TD>
              <TD><StatusBadge status={r.status} /></TD>
              <TD className="whitespace-nowrap text-xs">{fmtDateTime(r.submitted_at)}</TD>
              <TD><MiniBar value={r.docs_accepted} max={r.docs_total} tone={r.docs_total && r.docs_accepted === r.docs_total ? "green" : "gold"} label="Accepted documents" /></TD>
              <TD>
                <div className="flex gap-1">
                  <Pill tone={r.email_verified ? "green" : "muted"} icon={Mail} title={r.email_verified ? "Email verified" : "Email not verified"} />
                  <Pill tone={r.mobile_verified ? "green" : "muted"} icon={Phone} title={r.mobile_verified ? "Mobile verified" : "Mobile not verified"} />
                  <Pill tone={r.aadhaar_verified ? "green" : "muted"} icon={Fingerprint} title={r.aadhaar_verified ? "Aadhaar verified" : "Aadhaar not verified"} />
                </div>
              </TD>
              <TD className="text-right"><Link href={`/admin/admissions/${r.id}`} aria-label="Open application" className="inline-flex text-muted-foreground hover:text-primary"><ExternalLink className="h-4 w-4" /></Link></TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
