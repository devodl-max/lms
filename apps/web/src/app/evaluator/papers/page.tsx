import type { Metadata } from "next";
import Link from "next/link";
import { FileCheck2, ClipboardCheck } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { fromNow } from "@/lib/utils";

export const metadata: Metadata = { title: "Question papers to evaluate" };
export const dynamic = "force-dynamic";

export default async function EvaluatorPapersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("evaluator");
  const db = createAdminClient();
  const { data: mine } = await db.from("subject_evaluators").select("subject_id, subjects(code, name)").eq("evaluator_id", user.id);
  const subj = new Map(((mine ?? []) as unknown as { subject_id: string; subjects: { code: string; name: string } }[]).map((m) => [m.subject_id, `${m.subjects.code} · ${m.subjects.name}`]));
  const { data } = subj.size ? await db.from("question_papers").select("id, title, subject_id, status, version, submitted_at, created_by").in("subject_id", [...subj.keys()]).neq("status", "draft").neq("created_by", user.id).order("submitted_at", { ascending: false }) : { data: [] };
  const rows = [...(data ?? [])].sort((a, b) => Number(b.status === "in_evaluation") - Number(a.status === "in_evaluation"));
  return (
    <div>
      <PageHeader title="Question papers" subtitle={subj.size ? `You evaluate ${[...subj.values()].map((x) => x.split(" · ")[0]).join(", ")}` : "No subject assigned yet"} icon={FileCheck2} />
      {(await searchParams).gone === "1" ? <p role="status" data-testid="paper-gone" className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-sm">That question paper has been removed. Here are the current papers.</p> : null}
      {!rows.length ? <EmptyState icon={ClipboardCheck} title="Nothing to evaluate" /> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="qp-eval-list">{rows.map((r) => (
          <li key={r.id}><Link href={`/evaluator/papers/${r.id}`} className="ssu-card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md"><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.title}</span><span className="block truncate text-xs text-muted-foreground">{subj.get(r.subject_id)}</span><span className="text-xs text-muted-foreground">Version {r.version} · {fromNow(r.submitted_at)}</span></span><StatusBadge status={r.status} /></Link></li>
        ))}</ul>
      )}
    </div>
  );
}
