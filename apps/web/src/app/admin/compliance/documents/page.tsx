import Link from "next/link";
import { FileText, Plus, ExternalLink, Pencil, Paperclip } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Textarea, Field } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { renderMarkdown } from "@/lib/markdown";
import { fmtDate } from "@/lib/utils";
import { ActionButton, ActionForm } from "../../_components/p2-client";
import { saveDocument, deleteDocument } from "../actions";
import { ComplianceTabs } from "../tabs";

/** Policy documents manager: compliance_documents CRUD with markdown preview and optional file attachment. */
export default async function ComplianceDocumentsPage({ searchParams }: PageProps<"/admin/compliance/documents">) {
  await requireRole(["admin", "super_admin"]);
  const sp = await searchParams;
  const admin = createAdminClient();
  const { data } = await admin.from("compliance_documents").select("*").order("checklist_section").order("title");
  const docs = data ?? [];
  const editId = typeof sp.edit === "string" ? sp.edit : "";
  const creating = sp.new === "1";
  const editing = editId ? docs.find((d) => d.id === editId) : null;
  const showForm = creating || !!editing;
  const fileUrl = editing?.file_ref ? (await admin.storage.from("compliance").createSignedUrl(editing.file_ref, 600)).data?.signedUrl : null;

  return (
    <div>
      <PageHeader title="Policy documents" subtitle="Drafts and approved versions of every policy the compliance check asks for. Published at /policies." icon={FileText}
        actions={<Button asChild variant="gold" size="sm"><Link href="/admin/compliance/documents?new=1"><Plus /> New document</Link></Button>} />
      <ComplianceTabs active="/admin/compliance/documents" />

      {showForm ? (
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>{editing ? `Edit: ${editing.title}` : "New policy document"}</CardTitle><CardDescription>Markdown body. Bump the version when content changes.</CardDescription></CardHeader>
            <CardContent>
              <ActionForm action={saveDocument} submitLabel={editing ? "Save changes" : "Create document"}>
                {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Section" required hint="e.g. E, G/R"><Input name="checklist_section" defaultValue={editing?.checklist_section ?? ""} required maxLength={10} /></Field>
                  <Field label="Version" required><Input name="version" defaultValue={editing?.version ?? "1.0"} required /></Field>
                  <Field label="Effective from"><Input type="date" name="effective_from" defaultValue={editing?.effective_from ?? ""} /></Field>
                </div>
                <Field label="Title" required><Input name="title" defaultValue={editing?.title ?? ""} required /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Slug" hint="Public URL: /policies/<slug>"><Input name="slug" defaultValue={editing?.slug ?? ""} /></Field>
                  <Field label="Approved by"><Input name="approved_by" defaultValue={editing?.approved_by ?? "Director, CDOE"} /></Field>
                </div>
                <Field label="Body (Markdown)"><Textarea name="body_md" rows={16} defaultValue={editing?.body_md ?? ""} className="font-mono text-xs" /></Field>
                <Field label="Attach signed PDF / DOC (optional)" hint={editing?.file_ref ? "A file is already attached; uploading replaces it." : "Stored privately; max 50 MB."}><Input type="file" name="file" accept=".pdf,.doc,.docx,.png,.jpg" /></Field>
              </ActionForm>
              <div className="mt-2 flex justify-between text-xs">
                <Link href="/admin/compliance/documents" className="text-muted-foreground underline">Close editor</Link>
                {fileUrl ? <a href={fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary underline"><Paperclip className="h-3.5 w-3.5" /> Current attachment</a> : null}
              </div>
            </CardContent>
          </Card>
          <Card className="max-h-[900px] overflow-y-auto">
            <CardHeader><CardTitle>Preview</CardTitle><CardDescription>Saved version as it appears publicly</CardDescription></CardHeader>
            <CardContent>{editing?.body_md ? <article className="prose-ssu text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(editing.body_md) }} /> : <p className="text-sm text-muted-foreground">Save to preview.</p>}</CardContent>
          </Card>
        </div>
      ) : null}

      {!docs.length ? <EmptyState icon={FileText} title="No documents yet" description="Run the seed or create the first policy." /> : (
        <Table>
          <THead><TR><TH>Sec.</TH><TH>Title</TH><TH>Version</TH><TH>Effective</TH><TH>Approved by</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {docs.map((d) => (
              <TR key={d.id}>
                <TD><Badge variant="secondary">{d.checklist_section}</Badge></TD>
                <TD className="font-medium">{d.title}{d.file_ref ? <Paperclip className="ml-1 inline h-3.5 w-3.5 text-muted-foreground" /> : null}</TD>
                <TD>v{d.version}</TD>
                <TD>{fmtDate(d.effective_from)}</TD>
                <TD className="text-xs text-muted-foreground">{d.approved_by ?? "—"}</TD>
                <TD>
                  <div className="flex justify-end gap-1">
                    {d.slug ? <Button asChild size="icon-sm" variant="ghost" aria-label="View public page"><Link href={`/policies/${d.slug}`} target="_blank"><ExternalLink /></Link></Button> : null}
                    <Button asChild size="icon-sm" variant="ghost" aria-label="Edit"><Link href={`/admin/compliance/documents?edit=${d.id}`}><Pencil /></Link></Button>
                    <ActionButton size="sm" variant="ghost" className="text-destructive" confirm={`Delete “${d.title}”? The public page will disappear.`} action={deleteDocument.bind(null, d.id)}>Delete</ActionButton>
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
