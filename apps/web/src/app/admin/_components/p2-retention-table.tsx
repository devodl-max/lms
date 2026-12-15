import { Plus, Trash2, Lock } from "lucide-react";
import { Table, THead, TBody, TR, TH, TD, EmptyState } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/utils";
import type { Tables } from "@/lib/db/types";
import { ActionButton, ActionDialog } from "./p2-client";
import { upsertRetention, deleteRetention } from "../settings/actions";

const MANDATORY = ["proctoring_sessions", "exam_attempts", "activity_logs"];

/** Server component: data_retention editor shared by Settings and Compliance → Retention. */
export function RetentionTable({ rows }: { rows: Tables<"data_retention">[] }) {
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ActionDialog title="Add retention rule" trigger={<Button size="sm" variant="outline"><Plus /> Add rule</Button>} action={upsertRetention} submitLabel="Save">
          <Field label="Entity (table)" required hint="e.g. submissions, notifications"><Input name="entity" pattern="[a-z_]{3,60}" required /></Field>
          <Field label="Retain (years)" required><Input type="number" name="retain_years" min={1} max={50} defaultValue={3} required /></Field>
          <Field label="Note"><Textarea name="note" rows={2} /></Field>
        </ActionDialog>
      </div>
      {!rows.length ? <EmptyState icon={Lock} title="No retention rules" /> : (
        <Table>
          <THead><TR><TH>Entity</TH><TH>Retain</TH><TH>Note</TH><TH>Updated</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.entity}>
                <TD className="font-mono text-xs">{r.entity} {MANDATORY.includes(r.entity) ? <Badge variant="gold" className="ml-1"><Lock className="h-3 w-3" /> UGC</Badge> : null}</TD>
                <TD className="font-semibold">{r.retain_years} year{r.retain_years === 1 ? "" : "s"}</TD>
                <TD className="max-w-md text-xs text-muted-foreground">{r.note}</TD>
                <TD className="text-xs">{fmtDate(r.updated_at)}</TD>
                <TD className="text-right"><div className="flex justify-end gap-1">
                  <ActionDialog title={`Edit ${r.entity}`} trigger={<Button size="sm" variant="ghost">Edit</Button>} action={upsertRetention} submitLabel="Save">
                    <input type="hidden" name="entity" value={r.entity} />
                    <Field label="Retain (years)" required hint={MANDATORY.includes(r.entity) && r.entity !== "activity_logs" ? "Minimum 5 years (UGC)" : undefined}><Input type="number" name="retain_years" min={1} max={50} defaultValue={r.retain_years} required /></Field>
                    <Field label="Note"><Textarea name="note" rows={2} defaultValue={r.note ?? ""} /></Field>
                  </ActionDialog>
                  {!MANDATORY.includes(r.entity) ? <ActionButton size="icon-sm" variant="ghost" aria-label="Delete rule" icon={Trash2} confirm="Delete this retention rule?" action={deleteRetention.bind(null, r.entity)} /> : null}
                </div></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
