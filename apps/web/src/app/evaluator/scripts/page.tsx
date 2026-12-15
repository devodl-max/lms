import Link from "next/link";
import { FileText, Flag } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";
import { attemptCode, parseFlags } from "@/lib/exam/types";
import { EmptyState, PageHeader, Table, TBody, TD, TH, THead, TR } from "@/components/ui/blocks";
import { Badge, StatusBadge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "", label: "All" },
  { key: "assigned", label: "Assigned" },
  { key: "in_progress", label: "In progress" },
  { key: "submitted", label: "Submitted" },
  { key: "moderated", label: "Moderated" },
];

type Row = { id: string; status: string; created_at: string; updated_at: string; total: number | null; moderated_total: number | null; exam_attempts: { id: string; submitted_at: string | null; flags: unknown; exams: { starts_at: string; max_marks: number | null; subjects: { code: string; name: string } | null } | null } | null };

export default async function ScriptsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const user = await requireRole("evaluator");
  const admin = createAdminClient();
  let query = admin
    .from("evaluations")
    .select("id, status, created_at, updated_at, total, moderated_total, exam_attempts(id, submitted_at, flags, exams(starts_at, max_marks, subjects(code, name)))")
    .eq("evaluator_id", user.id)
    .order("created_at", { ascending: true });
  if (status === "moderated") query = query.in("status", ["moderated", "re_evaluation"]);
  else if (status) query = query.eq("status", status);
  const { data } = await query.limit(200);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div>
      <PageHeader title="Assigned scripts" subtitle="Anonymised answer scripts. Objective questions are already auto-scored; you mark the subjective ones." icon={FileText} crumbs={[{ label: "Evaluator", href: "/evaluator" }, { label: "Scripts" }]} />
      <div className="mb-4 flex gap-1.5 overflow-x-auto">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key ? `/evaluator/scripts?status=${t.key}` : "/evaluator/scripts"} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", status === t.key ? "border-primary bg-primary text-white" : "bg-card hover:bg-muted")}>{t.label}</Link>
        ))}
      </div>
      {!rows.length ? (
        <EmptyState icon={FileText} title="No scripts in this view" description="Scripts appear here as soon as they are assigned to you." />
      ) : (
        <Table>
          <THead><TR><TH>Script</TH><TH>Subject</TH><TH>Exam date</TH><TH>Submitted</TH><TH>Flags</TH><TH>Marks</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>
            {rows.map((r) => {
              const flags = parseFlags(r.exam_attempts?.flags as never);
              const high = flags.filter((f) => f.severity === "high").length;
              return (
                <TR key={r.id}>
                  <TD className="font-mono font-semibold">{r.exam_attempts ? attemptCode(r.exam_attempts.id) : "—"}</TD>
                  <TD><div className="font-medium">{r.exam_attempts?.exams?.subjects?.name ?? "—"}</div><div className="text-xs text-muted-foreground">{r.exam_attempts?.exams?.subjects?.code}</div></TD>
                  <TD>{fmtDate(r.exam_attempts?.exams?.starts_at)}</TD>
                  <TD className="text-xs">{fmtDateTime(r.exam_attempts?.submitted_at)}</TD>
                  <TD>{flags.length ? <Badge variant={high ? "destructive" : "gold"}><Flag className="h-3 w-3" /> {flags.length}</Badge> : <span className="text-xs text-muted-foreground">none</span>}</TD>
                  <TD>{r.total !== null ? `${r.moderated_total ?? r.total} / ${r.exam_attempts?.exams?.max_marks ?? 70}` : <span className="text-xs text-muted-foreground">—</span>}</TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="text-right"><Link href={`/evaluator/scripts/${r.id}`} className="text-sm font-semibold text-primary hover:underline">{["assigned", "in_progress"].includes(r.status) ? "Evaluate" : "View"}</Link></TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
