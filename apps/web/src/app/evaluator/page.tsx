import Link from "next/link";
import { CheckCircle2, ClipboardList, FileText, Gavel, Hourglass, ShieldCheck } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/utils";
import { attemptCode } from "@/lib/exam/types";
import { ActionTile, EmptyState, PageHeader, Section, StatCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui/blocks";
import { StatusBadge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

type Row = { id: string; status: string; created_at: string; updated_at: string; total: number | null; exam_attempts: { id: string; submitted_at: string | null; exams: { starts_at: string; subjects: { code: string; name: string } | null } | null } | null };

export default async function EvaluatorHome() {
  const user = await requireRole("evaluator");
  const admin = createAdminClient();
  const { data } = await admin
    .from("evaluations")
    .select("id, status, created_at, updated_at, total, exam_attempts(id, submitted_at, exams(starts_at, subjects(code, name)))")
    .eq("evaluator_id", user.id)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as Row[];
  const count = (s: string[]) => rows.filter((r) => s.includes(r.status)).length;
  const queue = rows.filter((r) => ["assigned", "in_progress"].includes(r.status)).slice(0, 8);

  return (
    <div>
      <PageHeader title="Evaluator workspace" subtitle="Anonymised answer scripts assigned to you. Enter marks per question and submit for moderation." icon={Gavel} image="/brand/ssu-iconic-building-wide.webp" />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Assigned" value={count(["assigned"])} icon={ClipboardList} tone="gold" href="/evaluator/scripts?status=assigned" />
        <StatCard label="In progress" value={count(["in_progress"])} icon={Hourglass} tone="maroon" href="/evaluator/scripts?status=in_progress" />
        <StatCard label="Submitted" value={count(["submitted"])} icon={CheckCircle2} tone="green" href="/evaluator/scripts?status=submitted" />
        <StatCard label="Moderated" value={count(["moderated", "re_evaluation"])} icon={ShieldCheck} tone="muted" href="/evaluator/scripts?status=moderated" />
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ActionTile title="Assigned scripts" description="Start with the oldest script" icon={FileText} href="/evaluator/scripts" image="/brand/ssu-iconic-building-wide.webp" badge={count(["assigned", "in_progress"]) ? <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-ink">{count(["assigned", "in_progress"])} pending</span> : undefined} />
        <ActionTile title="Submitted for moderation" description="Scripts awaiting faculty moderation" icon={CheckCircle2} href="/evaluator/scripts?status=submitted" tone="green" />
        <ActionTile title="Evaluation guidelines" description="Rubrics, anonymity and moderation rules" icon={ShieldCheck} href="/helpcenter" tone="gold" />
      </div>
      <Section title="Your queue" description="Scripts are identified by an attempt code only; student identity is never shown.">
        {!queue.length ? (
          <EmptyState icon={ClipboardList} title="Nothing to evaluate right now" description="New scripts are assigned automatically when students submit exams with subjective questions." />
        ) : (
          <Table>
            <THead><TR><TH>Script</TH><TH>Subject</TH><TH>Exam date</TH><TH>Assigned</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {queue.map((r) => (
                <TR key={r.id}>
                  <TD className="font-mono font-semibold">{r.exam_attempts ? attemptCode(r.exam_attempts.id) : "—"}</TD>
                  <TD>{r.exam_attempts?.exams?.subjects?.name ?? "—"} <span className="text-xs text-muted-foreground">{r.exam_attempts?.exams?.subjects?.code}</span></TD>
                  <TD>{fmtDate(r.exam_attempts?.exams?.starts_at)}</TD>
                  <TD>{fmtDate(r.created_at)}</TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="text-right"><Link href={`/evaluator/scripts/${r.id}`} className="text-sm font-semibold text-primary hover:underline">Open</Link></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Section>
    </div>
  );
}
