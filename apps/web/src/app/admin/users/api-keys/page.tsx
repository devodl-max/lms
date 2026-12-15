import { KeyRound, Plus, Ban } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx } from "../../_components/p2-lib";
import { ActionButton } from "../../_components/p2-client";
import { SecretActionDialog } from "../../_components/p2-secret-dialog";
import { createApiKey, revokeApiKey } from "../actions";
import { API_SCOPES } from "../constants";

export default async function ApiKeysPage() {
  const { admin } = await adminCtx();
  const { data: keys } = await admin.from("api_keys").select("*").order("created_at", { ascending: false });
  return (
    <div>
      <PageHeader title="API keys" crumbs={[{ label: "Users & Roles", href: "/admin/users" }, { label: "API keys" }]} icon={KeyRound} subtitle="Scoped keys for ERP, examination system, proctoring, payment gateway and Turnitin integrations (/api/v1/*). Only the SHA-256 hash is stored."
        actions={
          <SecretActionDialog title="Create API key" description="The plain key is shown exactly once." trigger={<Button variant="gold"><Plus /> New key</Button>} action={createApiKey} submitLabel="Generate key" secretLabel="Your new API key">
            <Field label="Name" required><Input name="name" placeholder="ERP sync (SAP)" required /></Field>
            <div>
              <Label>Scopes</Label>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg border p-2">
                {API_SCOPES.map((s) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" name="scopes" value={s} className="h-4 w-4 accent-[var(--ssu-maroon)]" />{s}</label>)}
              </div>
            </div>
          </SecretActionDialog>
        } />
      {!keys?.length ? <EmptyState icon={KeyRound} title="No API keys" description="Create a key for each external system. Keys are sent as Authorization: Bearer <key>." /> : (
        <Table>
          <THead><TR><TH>Name</TH><TH>Prefix</TH><TH>Scopes</TH><TH>Last used</TH><TH>Created</TH><TH>Status</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {keys.map((k) => (
              <TR key={k.id}>
                <TD className="font-medium">{k.name}</TD>
                <TD className="font-mono text-xs">{k.prefix}…</TD>
                <TD><div className="flex flex-wrap gap-1">{k.scopes.map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div></TD>
                <TD className="text-xs">{k.last_used_at ? fmtDateTime(k.last_used_at) : "never"}</TD>
                <TD className="text-xs">{fmtDateTime(k.created_at)}</TD>
                <TD>{k.active ? <Badge variant="success">active</Badge> : <Badge variant="destructive">revoked</Badge>}</TD>
                <TD className="text-right">{k.active ? <ActionButton size="sm" variant="ghost" icon={Ban} confirm="Revoke this key? Integrations using it will stop working." action={revokeApiKey.bind(null, k.id)}>Revoke</ActionButton> : null}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
