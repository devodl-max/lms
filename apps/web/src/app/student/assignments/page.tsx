import Link from "next/link";
import { ClipboardList, CheckCircle2, Clock, AlertTriangle, ShieldCheck, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/blocks";
import { fmtDate, cn } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { Countdown } from "../_components/countdown";
import { ReadOnlyBanner, Pill } from "../_components/misc";

export type AssignmentState = "due" | "late" | "submitted" | "graded";

export default async function AssignmentsPage() {
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  if (!enrolment) return <EmptyState icon={ClipboardList} title="No active enrolment" />;
  const [{ data: assignments }, { data: subs }, { data: subjects }] = await Promise.all([
    supabase.from("assignments").select("id, title, due_at, subject_id, max_marks, turnitin_enabled, peer_review, group_assignment, resubmission_rule").order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("submissions").select("assignment_id, marks, submitted_at, attempt_no, similarity_score").eq("student_id", user.id),
    supabase.from("subjects").select("id, code, name").eq("program_id", enrolment.program_id),
  ]);
  const subj = new Map((subjects ?? []).map((s) => [s.id, s] as const));
  const now = new Date();
  const list = (assignments ?? []).map((a) => {
    const mine = (subs ?? []).filter((s) => s.assignment_id === a.id).sort((x, y) => y.attempt_no - x.attempt_no);
    const latest = mine[0];
    const state: AssignmentState = latest ? (latest.marks !== null ? "graded" : "submitted") : a.due_at && new Date(a.due_at) < now ? "late" : "due";
    return { ...a, latest, state, attempts: mine.length };
  });
  const counts = { due: list.filter((a) => a.state === "due").length, late: list.filter((a) => a.state === "late").length, submitted: list.filter((a) => a.state === "submitted").length, graded: list.filter((a) => a.state === "graded").length };
  const order: AssignmentState[] = ["late", "due", "submitted", "graded"];
  list.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));

  return (
    <div>
      <PageHeader title="Assignments" subtitle="Rubric-graded work with Turnitin similarity checks." icon={ClipboardList} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment.status} /> : null}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Due" value={counts.due} icon={Clock} tone="gold" />
        <StatCard label="Late" value={counts.late} icon={AlertTriangle} tone={counts.late ? "maroon" : "muted"} />
        <StatCard label="Submitted" value={counts.submitted} icon={CheckCircle2} tone="muted" />
        <StatCard label="Graded" value={counts.graded} icon={ShieldCheck} tone="green" />
      </div>
      {list.length === 0 ? <EmptyState icon={ClipboardList} title="No assignments yet" description="Faculty publish assignments per subject; they will appear here with their deadlines." /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((a) => (
            <Link key={a.id} href={`/student/assignments/${a.id}`} className={cn("ssu-card flex items-center gap-3 p-4 transition-shadow hover:shadow-md", a.state === "late" && "border-destructive/40")}>
              <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", a.state === "graded" ? "bg-green/10 text-green" : a.state === "submitted" ? "bg-primary/10 text-primary" : a.state === "late" ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-ink")}>
                {a.state === "graded" ? <ShieldCheck className="h-5 w-5" /> : a.state === "submitted" ? <CheckCircle2 className="h-5 w-5" /> : a.state === "late" ? <AlertTriangle className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{a.title}</div>
                <div className="text-xs text-muted-foreground">{subj.get(a.subject_id)?.code} · {a.max_marks} marks{a.due_at ? ` · due ${fmtDate(a.due_at)}` : ""}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {a.turnitin_enabled ? <Pill tone="maroon"><ShieldCheck className="h-3 w-3" /> Turnitin</Pill> : null}
                  {a.peer_review ? <Pill tone="gold"><Users className="h-3 w-3" /> Peer review</Pill> : null}
                  {a.group_assignment ? <Pill>Group</Pill> : null}
                </div>
              </div>
              <div className="text-right">
                {a.state === "graded" ? <div className="text-lg font-bold text-green">{a.latest?.marks}<span className="text-xs text-muted-foreground">/{a.max_marks}</span></div> : a.state === "submitted" ? <Pill tone="maroon">Submitted</Pill> : a.due_at ? <Countdown to={a.due_at} /> : <Pill>Open</Pill>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
