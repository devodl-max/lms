import { FileText, Plus, Pencil, Trash2, Send } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx } from "../../_components/p2-lib";
import { ActionButton, ActionDialog } from "../../_components/p2-client";
import { TemplateEditor } from "../../_components/p2-template-editor";
import { upsertTemplate, deleteTemplate, testTemplate } from "../actions";

export default async function TemplatesPage() {
  const { admin } = await adminCtx();
  const { data: tpls } = await admin.from("notification_templates").select("*").order("key");
  return (
    <div>
      <PageHeader title="Notification templates" crumbs={[{ label: "Announcements", href: "/admin/announcements" }, { label: "Templates" }]} icon={FileText} subtitle="Subject, body and SMS text per event key with {{variable}} placeholders. Used by server actions and scheduled jobs."
        actions={<ActionDialog title="New template" trigger={<Button variant="gold"><Plus /> New template</Button>} action={upsertTemplate} submitLabel="Create" wide><TemplateEditor /></ActionDialog>} />
      {!tpls?.length ? <EmptyState icon={FileText} title="No templates" description="Seeded templates are created by migration 0002; add your own keys here." /> : (
        <Table>
          <THead><TR><TH>Key</TH><TH>Subject</TH><TH>Body</TH><TH>Channels</TH><TH>Updated</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {tpls.map((t) => (
              <TR key={t.key}>
                <TD className="font-mono text-xs">{t.key}</TD>
                <TD className="max-w-[14rem] truncate text-sm">{t.subject}</TD>
                <TD className="max-w-md truncate text-xs text-muted-foreground">{t.body}</TD>
                <TD><div className="flex gap-1">{t.channels.map((c) => <Badge key={c} variant="secondary">{c}</Badge>)}</div></TD>
                <TD className="text-xs">{fmtDateTime(t.updated_at)}</TD>
                <TD className="text-right"><div className="flex justify-end gap-1">
                  <ActionButton size="icon-sm" variant="ghost" aria-label="Send test to me" icon={Send} action={testTemplate.bind(null, t.key)} refresh={false} />
                  <ActionDialog title={`Edit ${t.key}`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit template"><Pencil /></Button>} action={upsertTemplate} submitLabel="Save" wide>
                    <TemplateEditor initial={{ key: t.key, subject: t.subject, body: t.body, sms: t.sms, channels: t.channels }} />
                  </ActionDialog>
                  <ActionButton size="icon-sm" variant="ghost" aria-label="Delete template" icon={Trash2} confirm={`Delete template ${t.key}? Code that references it will fall back to a plain title.`} action={deleteTemplate.bind(null, t.key)} />
                </div></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
