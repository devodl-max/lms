import type { Metadata } from "next";
import { Sparkles, Check, X, Hourglass, ShieldCheck, Ban } from "lucide-react";
import { PageHeader, EmptyState, Section, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Tile } from "@/components/viz";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx } from "../../_components/p2-lib";
import { ActionDialog } from "../../_components/p2-client";
import { decideGrace } from "../actions";

export const metadata: Metadata = { title: "Grace marks" };
export const dynamic = "force-dynamic";

type Row = {
  id: string; marks: number; remarks: string; status: string; created_at: string; decided_at: string | null; decision_note: string | null; requested_by: string; decided_by: string | null;
  subjects: { code: string; name: string } | null;
  enrolments: { enrolment_id: string; profiles: { full_name: string } | null } | null;
  batch_semesters: { semesters: { number: number } | null } | null;
};

/** Grace marks proposed by admins (from Results), approved or rejected by a super admin. */
export default async function GraceMarksPage() {
  const { admin, user } = await adminCtx();
  const isSuper = user.roles.includes("super_admin");
  const { data } = await admin.from("grace_marks")
    .select("id, marks, remarks, status, created_at, decided_at, decision_note, requested_by, decided_by, subjects(code, name), enrolments(enrolment_id, profiles!enrolments_student_id_fkey(full_name)), batch_semesters(semesters(number))")
    .order("created_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as unknown as Row[];
  const ids = [...new Set(rows.flatMap((r) => [r.requested_by, r.decided_by]).filter(Boolean))] as string[];
  const { data: ppl } = ids.length ? await admin.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nm = new Map((ppl ?? []).map((p) => [p.id, p.full_name]));
  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");
  const who = (r: Row) => <><div className="font-medium">{r.enrolments?.profiles?.full_name ?? "—"}</div><div className="font-mono text-[10px] text-muted-foreground">{r.enrolments?.enrolment_id}</div></>;
  return (
    <div>
      <PageHeader title="Grace marks" subtitle={isSuper ? "Approve or reject requests. Approved marks update the result and re-check promotion." : "Propose grace marks from Results (pencil icon per subject). A super admin approves them."} icon={Sparkles} crumbs={[{ label: "Results", href: "/admin/results" }, { label: "Grace marks" }]} />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <Tile icon={Hourglass} value={pending.length} label="Waiting" tone={3} />
        <Tile icon={ShieldCheck} value={rows.filter((r) => r.status === "approved").length} label="Approved" tone={4} />
        <Tile icon={Ban} value={rows.filter((r) => r.status === "rejected").length} label="Rejected" tone={1} />
      </div>
      <Section title="Waiting for approval">
        {!pending.length ? <EmptyState icon={Hourglass} title="Nothing waiting" /> : (
          <Table data-testid="grace-pending"><THead><TR><TH>Learner</TH><TH>Subject</TH><TH>Marks</TH><TH>Reason</TH><TH>Asked by</TH><TH className="text-right">Decision</TH></TR></THead>
            <TBody>{pending.map((r) => (
              <TR key={r.id}>
                <TD>{who(r)}</TD><TD>{r.subjects?.code} <span className="text-xs text-muted-foreground">· Sem {r.batch_semesters?.semesters?.number}</span></TD>
                <TD className="text-lg font-bold">+{Number(r.marks)}</TD><TD className="max-w-xs text-sm">{r.remarks}</TD>
                <TD className="text-xs">{nm.get(r.requested_by)}<div className="text-muted-foreground">{fmtDateTime(r.created_at)}</div></TD>
                <TD className="text-right">{isSuper && r.requested_by !== user.id ? (
                  <div className="flex justify-end gap-1.5">
                    <ActionDialog title="Approve grace marks" description={`+${Number(r.marks)} for ${r.enrolments?.profiles?.full_name} in ${r.subjects?.code}`} trigger={<Button size="sm" variant="success"><Check /> Approve</Button>} action={decideGrace.bind(null, r.id, true)} submitLabel="Approve">
                      <Field label="Note (optional)"><Textarea name="note" rows={2} /></Field>
                    </ActionDialog>
                    <ActionDialog title="Reject grace marks" trigger={<Button size="sm" variant="outline"><X /> Reject</Button>} action={decideGrace.bind(null, r.id, false)} submitLabel="Reject" variant="destructive">
                      <Field label="Reason" required><Textarea name="note" rows={2} required minLength={3} /></Field>
                    </ActionDialog>
                  </div>
                ) : <span className="text-xs text-muted-foreground">{isSuper ? "Another super admin decides your own request" : "Super admin decides"}</span>}</TD>
              </TR>
            ))}</TBody></Table>
        )}
      </Section>
      <Section title="Decided">
        {!done.length ? <EmptyState icon={Sparkles} title="No decisions yet" /> : (
          <Table><THead><TR><TH>Learner</TH><TH>Subject</TH><TH>Marks</TH><TH>Reason</TH><TH>Decision</TH></TR></THead>
            <TBody>{done.map((r) => (
              <TR key={r.id}><TD>{who(r)}</TD><TD>{r.subjects?.code}</TD><TD>+{Number(r.marks)}</TD><TD className="max-w-xs text-sm">{r.remarks}</TD>
                <TD><StatusBadge status={r.status} /><div className="text-[11px] text-muted-foreground">{r.decided_by ? nm.get(r.decided_by) : ""}{r.decided_at ? ` · ${fmtDateTime(r.decided_at)}` : ""}</div>{r.decision_note ? <div className="text-xs">{r.decision_note}</div> : null}</TD></TR>
            ))}</TBody></Table>
        )}
      </Section>
    </div>
  );
}
