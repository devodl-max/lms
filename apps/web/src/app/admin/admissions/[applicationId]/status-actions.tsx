"use client";
import * as React from "react";
import { ShieldCheck, Star, XCircle, Wallet, LogOut, MessageSquarePlus, CheckCheck } from "lucide-react";
import { ActionDialog, ActionButton } from "../../_components/p1-action-dialog";
import { acceptAllDocuments, verifyApplication, shortlistApplication, rejectApplication, markFeePaidOffline, withdrawApplication, addRemark } from "../actions";

export function StatusActions({ id, status, allDocsAccepted, hasInvoice, defaultAmount, pendingDocs = 0 }: { id: string; status: string; allDocsAccepted: boolean; hasInvoice: boolean; defaultAmount: number | null; pendingDocs?: number }) {
  const terminal = ["ENROLLED", "REJECTED", "WITHDRAWN"].includes(status);
  return (
    <div className="flex flex-col gap-2">
      {status === "APPLICANT" && pendingDocs > 0 ? (
        <ActionButton label={`Accept all ${pendingDocs} pending document${pendingDocs === 1 ? "" : "s"}`} icon={CheckCheck} variant="outline" size="default" className="justify-start" action={() => acceptAllDocuments({ applicationId: id })} />
      ) : null}
      <ActionDialog
        label="Verify" icon={ShieldCheck} variant="default" size="default" className="justify-start"
        disabled={status !== "APPLICANT" || !allDocsAccepted}
        title="Verify application" description={allDocsAccepted ? "Marks the application VERIFIED." : "All documents must be accepted first."}
        fields={[{ name: "remark", label: "Remark (optional)", type: "textarea" }]} confirmLabel="Verify"
        action={(v) => verifyApplication({ id, remark: v.remark })}
      />
      <ActionDialog
        label="Shortlist & raise fee invoice" icon={Star} variant="success" size="default" className="justify-start"
        disabled={status !== "VERIFIED"}
        title="Shortlist applicant" description="Moves to SHORTLISTED, creates the first-instalment invoice from the program fee structure and sends a fee-due notice."
        fields={[{ name: "remark", label: "Remark (optional)", type: "textarea" }]} confirmLabel="Shortlist"
        action={(v) => shortlistApplication({ id, remark: v.remark })}
      />
      <ActionDialog
        label="Mark fee paid (offline)" icon={Wallet} variant="gold" size="default" className="justify-start"
        disabled={status !== "SHORTLISTED"}
        title="Record offline payment" description={hasInvoice ? "Captures a payment against the open invoice, issues a receipt and enrols the student." : "No open invoice: one will be created from the fee structure, then paid."}
        fields={[
          { name: "amount", label: "Amount (INR)", type: "number", required: true, defaultValue: defaultAmount ?? undefined },
          { name: "reference", label: "Reference (DD / UTR / cash receipt no.)", placeholder: "optional" },
          { name: "remark", label: "Remark", type: "textarea" },
        ]}
        confirmLabel="Record & enrol"
        action={(v) => markFeePaidOffline({ id, amount: Number(v.amount), reference: v.reference, remark: v.remark })}
      />
      <ActionDialog
        label="Reject" icon={XCircle} variant="destructive" size="default" className="justify-start"
        disabled={terminal}
        title="Reject application" fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} confirmLabel="Reject"
        action={(v) => rejectApplication({ id, reason: v.reason })}
      />
      <ActionDialog
        label="Withdraw" icon={LogOut} variant="outline" size="default" className="justify-start"
        disabled={["ENROLLED", "WITHDRAWN"].includes(status)}
        title="Withdraw application" description="Use when the applicant asks to withdraw." fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} confirmLabel="Withdraw"
        action={(v) => withdrawApplication({ id, reason: v.reason })}
      />
    </div>
  );
}

export function RemarkForm({ id }: { id: string }) {
  return (
    <ActionDialog label="Add remark" icon={MessageSquarePlus} variant="outline" title="Add internal remark" fields={[{ name: "text", label: "Remark", type: "textarea", required: true }]} confirmLabel="Save" action={(v) => addRemark({ id, text: v.text })} />
  );
}
