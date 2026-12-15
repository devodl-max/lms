import { Gavel, ShieldCheck, RotateCcw, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, StatCard } from "@/components/ui/blocks";
import { EvaluationQueue, type EvalRow, type TurnitinRow } from "./evaluation-queue";

export default async function EvaluationPage({ searchParams }: PageProps<"/faculty/evaluation">) {
  const sp = await searchParams;
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [{ data: evals }, { data: subs }] = await Promise.all([
    supabase.from("evaluations").select("id, status, total, moderated_total, marks, re_evaluation_request, updated_at, evaluator:profiles!evaluations_evaluator_id_fkey(full_name), attempt:exam_attempts!inner(id, student_id, submitted_at, auto_score, exam:exams!inner(id, subject_id, max_marks, starts_at, subject:subjects(code, name)))").in("attempt.exam.subject_id", ids.length ? ids : none).order("updated_at", { ascending: false }).limit(1000),
    supabase.from("submissions").select("id, similarity_score, similarity_report_url, submitted_at, student:profiles!submissions_student_id_fkey(full_name), assignment:assignments!inner(id, title, subject_id, subject:subjects(code))").in("assignment.subject_id", ids.length ? ids : none).not("similarity_score", "is", null).order("similarity_score", { ascending: false }).limit(500),
  ]);
  const rows: EvalRow[] = (evals ?? []).filter((e) => e.attempt?.exam).map((e) => ({
    id: e.id, status: e.status, total: e.total == null ? null : Number(e.total), moderated_total: e.moderated_total == null ? null : Number(e.moderated_total), marks: (e.marks as Record<string, number>) ?? {},
    request: (e.re_evaluation_request as Record<string, unknown> | null) ?? null, updated_at: e.updated_at, evaluator: e.evaluator?.full_name ?? "—",
    script: e.attempt!.id.slice(0, 8).toUpperCase(), auto_score: e.attempt!.auto_score == null ? null : Number(e.attempt!.auto_score), submitted_at: e.attempt!.submitted_at,
    subject_id: e.attempt!.exam!.subject_id, subject: e.attempt!.exam!.subject?.code ?? "", exam_date: e.attempt!.exam!.starts_at, max_marks: Number(e.attempt!.exam!.max_marks),
  }));
  const turnitin: TurnitinRow[] = (subs ?? []).map((s) => ({ id: s.id, score: Number(s.similarity_score), url: s.similarity_report_url, student: s.student?.full_name ?? "Student", assignment: s.assignment?.title ?? "", assignment_id: s.assignment?.id ?? "", subject: s.assignment?.subject?.code ?? "", submitted_at: s.submitted_at }));
  const counts = { submitted: rows.filter((r) => r.status === "submitted").length, re: rows.filter((r) => r.status === "re_evaluation").length, moderated: rows.filter((r) => r.status === "moderated").length, flagged: turnitin.filter((t) => t.score >= 25).length };

  return (
    <div>
      <PageHeader title="Evaluation & Moderation" subtitle="Moderate evaluator marks for your subjects' exams, resolve re-evaluation requests and review Turnitin reports." icon={Gavel} image="/brand/ssu-iconic-building-wide.webp" crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Evaluation" }]} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Awaiting moderation" value={counts.submitted} icon={Gavel} tone={counts.submitted ? "maroon" : "muted"} />
        <StatCard label="Re-evaluation requests" value={counts.re} icon={RotateCcw} tone={counts.re ? "gold" : "muted"} />
        <StatCard label="Moderated" value={counts.moderated} icon={CheckCircle2} tone="green" />
        <StatCard label="Similarity ≥ 25%" value={counts.flagged} icon={ShieldCheck} tone={counts.flagged ? "maroon" : "muted"} />
      </div>
      <EvaluationQueue rows={rows} turnitin={turnitin} subjects={subjects.map((s) => ({ id: s.id, code: s.code }))} initialTab={typeof sp.tab === "string" ? sp.tab : "queue"} />
    </div>
  );
}
