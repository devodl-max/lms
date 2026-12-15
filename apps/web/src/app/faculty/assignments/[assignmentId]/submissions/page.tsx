import { notFound } from "next/navigation";
import { Users, ShieldCheck, Clock, CheckCircle2, Download, UserX } from "lucide-react";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/utils";
import { mySubjectIds } from "@/lib/faculty/guard";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { SubmissionsTable, type SubmissionRow } from "./submissions-table";

export default async function SubmissionsPage({ params }: PageProps<"/faculty/assignments/[assignmentId]/submissions">) {
  const { assignmentId } = await params;
  const ids = await mySubjectIds();
  const supabase = await createClient();
  const { data: a } = await supabase.from("assignments").select("id, title, subject_id, due_at, max_marks, rubric, resubmission_rule, turnitin_enabled, subject:subjects(code, name)").eq("id", assignmentId).maybeSingle();
  if (!a || !ids.includes(a.subject_id)) notFound();
  const { data: subs } = await supabase.from("submissions").select("id, student_id, file_ref, text_answer, submitted_at, attempt_no, similarity_score, similarity_report_url, marks, rubric_scores, feedback, graded_at, student:profiles!submissions_student_id_fkey(full_name, email)").eq("assignment_id", assignmentId).order("submitted_at", { ascending: false }).limit(2000);
  const rows: SubmissionRow[] = (subs ?? []).map((s) => ({ id: s.id, student_id: s.student_id, student: s.student?.full_name ?? "Student", email: s.student?.email ?? "", file_ref: s.file_ref, text_answer: s.text_answer, submitted_at: s.submitted_at, attempt_no: s.attempt_no, late: !!a.due_at && new Date(s.submitted_at) > new Date(a.due_at), similarity_score: s.similarity_score == null ? null : Number(s.similarity_score), similarity_report_url: s.similarity_report_url, marks: s.marks == null ? null : Number(s.marks), rubric_scores: (s.rubric_scores as Record<string, number>) ?? {}, feedback: s.feedback, graded_at: s.graded_at }));
  // Learners of this faculty member's batches for the subject who have not submitted anything yet.
  const { data: { user } } = await supabase.auth.getUser();
  const admin = createAdminClient();
  const { data: sf } = await admin.from("subject_faculty").select("batch_id").eq("subject_id", a.subject_id).eq("faculty_id", user!.id);
  const batchIds = (sf ?? []).map((x) => x.batch_id).filter((x): x is string => !!x);
  const { data: learners } = batchIds.length ? await admin.from("enrolments").select("student_id, enrolment_id, profiles!enrolments_student_id_fkey(full_name)").in("batch_id", batchIds).eq("status", "ACTIVE") : { data: [] as never[] };
  const submittedIds = new Set(rows.map((r) => r.student_id));
  const missing = (learners ?? []).filter((l) => !submittedIds.has(l.student_id)).map((l) => ({ id: l.enrolment_id, name: (l.profiles as unknown as { full_name: string } | null)?.full_name ?? "Learner" }));
  const graded = new Set(rows.filter((r) => r.marks != null).map((r) => r.student_id)).size;
  const flagged = rows.filter((r) => (r.similarity_score ?? 0) >= 25).length;

  return (
    <div>
      <PageHeader title={`Submissions · ${a.title}`} subtitle={`${a.subject?.code} · Max ${a.max_marks} marks${a.due_at ? ` · due ${fmtDateTime(a.due_at)} IST` : ""}`} icon={Users} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Assignments", href: "/faculty/assignments" }, { label: a.title, href: `/faculty/assignments/${a.id}` }, { label: "Submissions" }]}
        actions={<Button asChild variant="gold" size="sm"><a href={`/api/faculty/export?report=submissions&assignment=${a.id}&format=csv`}><Download /> Download CSV</a></Button>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Learners submitted" value={`${submittedIds.size}${learners?.length ? ` / ${learners.length}` : ""}`} hint={rows.length > submittedIds.size ? `${rows.length} attempts` : undefined} icon={Users} />
        <StatCard label="Graded" value={`${graded} / ${submittedIds.size}`} icon={CheckCircle2} tone="green" />
        <StatCard label="Not submitted" value={missing.length} hint={rows.filter((r) => r.late).length ? `${rows.filter((r) => r.late).length} late attempts` : undefined} icon={missing.length ? UserX : Clock} tone={missing.length ? "gold" : "muted"} />
        <StatCard label="Similarity ≥ 25%" value={flagged} icon={ShieldCheck} tone={flagged ? "maroon" : "muted"} />
      </div>
      {missing.length ? (
        <details className="mb-4 rounded-2xl border bg-card p-3 text-sm" data-testid="not-submitted">
          <summary className="cursor-pointer font-semibold">{missing.length} learner{missing.length === 1 ? " has" : "s have"} not submitted</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{missing.map((m) => <li key={m.id} className="text-muted-foreground"><span className="font-medium text-foreground">{m.name}</span> · {m.id}</li>)}</ul>
        </details>
      ) : null}
      {rows.length === 0 ? <EmptyState icon={Users} title="No submissions yet" description="Submissions appear here as students upload their work." /> : (
        <SubmissionsTable rows={rows} assignment={{ id: a.id, max_marks: Number(a.max_marks), rubric: (a.rubric as { criterion: string; max: number }[]) ?? [], late_penalty: Number((a.resubmission_rule as { late_penalty_percent?: number })?.late_penalty_percent ?? 0), turnitin_enabled: a.turnitin_enabled }} />
      )}
    </div>
  );
}
