import type { Metadata } from "next";
import Link from "next/link";
import { FileCheck2, Plus, Pencil, Undo2, Hourglass, ShieldCheck, Shuffle, ClipboardCheck } from "lucide-react";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";
import { Tile } from "@/components/viz";
import { createAdminClient } from "@/lib/supabase/server";
import { myDistinctSubjects, requireFaculty } from "@/lib/faculty/guard";
import { QP_STATUS, type QpStatus } from "@/lib/qp-rules";
import { fromNow } from "@/lib/utils";

export const metadata: Metadata = { title: "Question papers" };
export const dynamic = "force-dynamic";

export default async function QuestionPapersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireFaculty();
  const subjects = await myDistinctSubjects();
  const code = new Map(subjects.map((s) => [s.id, `${s.code} · ${s.name}`]));
  const { data } = subjects.length ? await createAdminClient().from("question_papers").select("id, title, subject_id, status, version, updated_at, created_by").in("subject_id", subjects.map((s) => s.id)).order("updated_at", { ascending: false }) : { data: [] };
  const rows = data ?? [];
  const n = (...s: string[]) => rows.filter((r) => s.includes(r.status)).length;
  return (
    <div>
      <PageHeader title="Question papers" subtitle="Set the paper, send it for evaluation, and it is sealed after approval." icon={FileCheck2} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Question papers" }]} actions={<LinkButton href="/faculty/question-papers/new" variant="gold"><Plus /> New paper</LinkButton>} />
      {(await searchParams).gone === "1" ? <p role="status" data-testid="paper-gone" className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-sm">That question paper has been removed. Here are the current papers.</p> : null}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={Pencil} value={n("draft")} label="Drafts" tone={2} /><Tile icon={Undo2} value={n("changes_requested")} label="Sent back to you" tone={1} />
        <Tile icon={Hourglass} value={n("in_evaluation", "evaluated")} label="Being checked" tone={3} /><Tile icon={ShieldCheck} value={n("approved")} label="Approved" tone={4} />
      </div>
      {!rows.length ? <EmptyState icon={FileCheck2} title="No papers yet" action={<LinkButton href="/faculty/question-papers/new"><Plus /> Set your first paper</LinkButton>} /> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="qp-list">
          {rows.map((r) => (
            <li key={r.id}><Link href={`/faculty/question-papers/${r.id}`} className="ssu-card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.title}</span><span className="block truncate text-xs text-muted-foreground">{code.get(r.subject_id)}</span><span className="text-xs text-muted-foreground">Version {r.version} · {fromNow(r.updated_at)}{r.created_by === user.id ? "" : " · by a co-teacher"}</span></span>
              <StatusBadge status={r.status} /><span className="sr-only">{QP_STATUS[r.status as QpStatus].label}</span>
            </Link></li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        {user.roles.includes("evaluator") ? <LinkButton href="/evaluator/papers" variant="outline" size="sm"><ClipboardCheck /> Papers I evaluate</LinkButton> : null}
        <LinkButton href="/faculty/papers" variant="ghost" size="sm"><Shuffle /> Practice sets from the question bank</LinkButton>
      </div>
    </div>
  );
}
