import type { Metadata } from "next";
import Link from "next/link";
import { FileCheck2, UserPlus, X, Hourglass, ShieldCheck, ClipboardCheck } from "lucide-react";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Tile } from "@/components/viz";
import { fromNow } from "@/lib/utils";
import { adminCtx } from "../_components/p2-lib";
import { ActionButton, ActionDialog } from "../_components/p2-client";
import { addEvaluator, removeEvaluator } from "./actions";

export const metadata: Metadata = { title: "Question papers" };
export const dynamic = "force-dynamic";

/** Status of every paper and who evaluates each subject. Only the super admin can open a paper's questions. */
export default async function AdminQuestionPapersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin, user } = await adminCtx();
  const isSuper = user.roles.includes("super_admin");
  const [{ data: papers }, { data: evals }, { data: subjects }, { data: faculty }] = await Promise.all([
    admin.from("question_papers").select("id, title, subject_id, status, version, updated_at, created_by").order("updated_at", { ascending: false }).limit(300),
    admin.from("subject_evaluators").select("subject_id, evaluator_id"),
    admin.from("subjects").select("id, code, name").order("code"),
    admin.from("profiles").select("id, full_name").contains("roles", ["faculty"]).eq("is_active", true).order("full_name"),
  ]);
  const sub = new Map((subjects ?? []).map((s) => [s.id, `${s.code} · ${s.name}`]));
  const nm = new Map((faculty ?? []).map((f) => [f.id, f.full_name]));
  const rows = [...(papers ?? [])].filter((p) => p.status !== "draft").sort((a, b) => Number(b.status === "evaluated") - Number(a.status === "evaluated"));
  const n = (s: string) => rows.filter((r) => r.status === s).length;
  const bySubject = new Map<string, string[]>();
  for (const e of evals ?? []) bySubject.set(e.subject_id, [...(bySubject.get(e.subject_id) ?? []), e.evaluator_id]);
  return (
    <div>
      <PageHeader title="Question papers" subtitle={isSuper ? "Papers waiting for your approval come first." : "Track papers and choose evaluators. The super admin opens and approves them."} icon={FileCheck2}
        actions={<ActionDialog title="Add an evaluator" description="An existing faculty member checks the papers of this subject." trigger={<Button variant="gold"><UserPlus /> Add evaluator</Button>} action={addEvaluator} submitLabel="Add">
          <Field label="Subject" required><Select name="subject_id" required defaultValue=""><option value="" disabled>Choose…</option>{(subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select></Field>
          <Field label="Faculty member" required hint="Cannot evaluate a paper they set themselves"><Select name="evaluator_id" required defaultValue=""><option value="" disabled>Choose…</option>{(faculty ?? []).map((f) => <option key={f.id} value={f.id}>{f.full_name}</option>)}</Select></Field>
        </ActionDialog>} />
      {(await searchParams).gone === "1" ? <p role="status" data-testid="paper-gone" className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-sm">That question paper has been removed. Here are the current papers.</p> : null}
      <div className="mb-5 grid grid-cols-3 gap-3"><Tile icon={ClipboardCheck} value={n("in_evaluation")} label="With evaluators" tone={2} /><Tile icon={Hourglass} value={n("evaluated")} label="Awaiting super admin" tone={3} /><Tile icon={ShieldCheck} value={n("approved")} label="Approved" tone={4} /></div>
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Section title="Papers">
          {!rows.length ? <EmptyState icon={FileCheck2} title="No papers sent yet" /> : <ul className="space-y-2" data-testid="qp-admin-list">{rows.map((r) => {
            const body = <><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.title}</span><span className="block truncate text-xs text-muted-foreground">{sub.get(r.subject_id)} · {nm.get(r.created_by) ?? "Teacher"} · v{r.version} · {fromNow(r.updated_at)}</span></span><StatusBadge status={r.status} /></>;
            return <li key={r.id}>{isSuper ? <Link href={`/admin/question-papers/${r.id}`} className="ssu-card flex items-center gap-3 p-3 hover:shadow-md">{body}</Link> : <div className="ssu-card flex items-center gap-3 p-3">{body}</div>}</li>;
          })}</ul>}
        </Section>
        <Section title="Evaluators by subject">
          {!bySubject.size ? <EmptyState icon={UserPlus} title="No evaluators yet" /> : <ul className="space-y-2">{[...bySubject].map(([sid, ids]) => (
            <li key={sid} className="ssu-card p-3"><div className="mb-1.5 text-sm font-semibold">{sub.get(sid)}</div><div className="flex flex-wrap gap-1.5">{ids.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pl-2.5 pr-1 text-xs">{nm.get(id) ?? "—"}<ActionButton size="icon-sm" variant="ghost" className="h-6 w-6" aria-label={`Remove ${nm.get(id)}`} icon={X} confirm="Remove this evaluator?" action={removeEvaluator.bind(null, sid, id)} /></span>)}</div></li>
          ))}</ul>}
        </Section>
      </div>
    </div>
  );
}
