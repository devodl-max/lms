import Link from "next/link";
import { notFound } from "next/navigation";
import { ListChecks, Timer, Repeat, Target, Play, CheckCircle2, XCircle, ArrowLeft, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/utils";
import { getStudentContext } from "../../_lib/data";
import { SubmitButton } from "../../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../../_components/misc";
import { startQuizAttempt } from "./actions";

const ERRORS: Record<string, string> = {
  attempts: "You have used all allowed attempts.",
  noquestions: "This quiz has no questions yet. Please tell your faculty.",
  readonly: "Your account is read-only.",
  start: "Could not start the attempt. Try again.",
  locked: "This quiz belongs to a chapter that is still locked. Finish the previous chapter first.",
};

export default async function QuizStartPage({ params, searchParams }: PageProps<"/student/quizzes/[quizId]">) {
  const { quizId } = await params;
  const sp = await searchParams;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const { data: quiz } = await supabase.from("quizzes").select("*").eq("id", quizId).maybeSingle();
  if (!quiz) notFound();
  const [{ data: attempts }, { data: chapter }] = await Promise.all([
    supabase.from("quiz_attempts").select("id, started_at, submitted_at, score, max_score, passed").eq("quiz_id", quizId).eq("student_id", user.id).order("started_at", { ascending: false }),
    quiz.chapter_id ? supabase.from("chapters").select("id, title, module_id").eq("id", quiz.chapter_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  let subjectId = quiz.subject_id;
  if (!subjectId && chapter) {
    const { data: m } = await supabase.from("modules").select("subject_id").eq("id", chapter.module_id).maybeSingle();
    subjectId = m?.subject_id ?? null;
  }
  const submitted = (attempts ?? []).filter((a) => a.submitted_at);
  const open = (attempts ?? []).find((a) => !a.submitted_at);
  const best = submitted.reduce((b, a) => Math.max(b, a.max_score ? Math.round((Number(a.score) / Number(a.max_score)) * 100) : 0), 0);
  const passed = submitted.some((a) => a.passed);
  const left = Math.max(0, quiz.attempts_allowed - submitted.length);
  const rules = (quiz.selection_rules ?? {}) as { count?: number };
  const count = quiz.question_ids?.length || rules.count || 5;
  const err = typeof sp.error === "string" ? ERRORS[sp.error] : null;
  const { data: unlockedRaw } = quiz.chapter_id ? await supabase.rpc("chapter_unlocked", { p_chapter_id: quiz.chapter_id }) : { data: true };
  const locked = unlockedRaw === false;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={quiz.title} subtitle={chapter ? `Chapter quiz · ${chapter.title}` : "Subject quiz"} icon={ListChecks} crumbs={[{ label: "My subjects", href: "/student/subjects" }, ...(subjectId ? [{ label: "Subject", href: `/student/subjects/${subjectId}` }] : []), { label: "Quiz" }]} />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      {err ? <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive">{err}</div> : null}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Questions" value={count} icon={ListChecks} tone="maroon" />
        <StatCard label="Pass mark" value={`${quiz.pass_percent}%`} icon={Target} tone="gold" />
        <StatCard label="Time limit" value={quiz.time_limit_minutes ? `${quiz.time_limit_minutes} min` : "None"} icon={Timer} tone="muted" />
        <StatCard label="Attempts" value={`${submitted.length} / ${quiz.attempts_allowed}`} hint={left ? `${left} left` : "none left"} icon={Repeat} tone={left ? "green" : "muted"} />
      </div>
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
          {passed ? <div className="flex items-center gap-2 text-green"><CheckCircle2 className="h-6 w-6" /> <span className="font-semibold">Passed · best {best}%</span></div> : submitted.length ? <div className="flex items-center gap-2 text-destructive"><XCircle className="h-6 w-6" /> <span className="font-semibold">Not passed yet · best {best}%</span></div> : <p className="text-sm text-muted-foreground">Questions are drawn {quiz.randomise ? "randomly" : "in order"} from the question bank. Answers autosave; you can submit any time.</p>}
          {locked ? (
            <div className="flex flex-col items-center gap-2" data-testid="quiz-locked"><Pill tone="muted"><Lock className="h-3 w-3" /> Locked</Pill><p className="text-sm text-muted-foreground">Finish the previous chapter to unlock this quiz.</p>{chapter && subjectId ? <LinkButton href={`/student/subjects/${subjectId}/chapters/${chapter.id}`} variant="outline" size="sm">Open chapter</LinkButton> : null}</div>
          ) : open ? (
            <LinkButton href={`/student/quizzes/${quizId}/attempt/${open.id}`} size="lg" variant="gold"><Play /> Resume attempt</LinkButton>
          ) : left > 0 && !readOnly ? (
            <form action={startQuizAttempt}>
              <input type="hidden" name="quiz_id" value={quizId} />
              <SubmitButton size="lg"><Play /> {submitted.length ? "Start new attempt" : "Start quiz"}</SubmitButton>
            </form>
          ) : (
            <Pill tone="muted">No attempts left</Pill>
          )}
          {subjectId ? <Link href={`/student/subjects/${subjectId}`} className="text-xs text-muted-foreground underline"><ArrowLeft className="inline h-3 w-3" /> Back to subject</Link> : null}
        </CardContent>
      </Card>
      {submitted.length ? (
        <Table className="mt-6">
          <THead><TR><TH>Attempt</TH><TH>Submitted</TH><TH>Score</TH><TH>Result</TH><TH></TH></TR></THead>
          <TBody>
            {submitted.map((a, i) => (
              <TR key={a.id}>
                <TD>#{submitted.length - i}</TD>
                <TD>{fmtDateTime(a.submitted_at)}</TD>
                <TD>{a.score} / {a.max_score}</TD>
                <TD>{a.passed ? <Pill tone="green">Pass</Pill> : <Pill tone="red">Fail</Pill>}</TD>
                <TD><Link href={`/student/quizzes/${quizId}/result/${a.id}`} className="text-primary underline">Review</Link></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      ) : (
        <EmptyState icon={ListChecks} title="No attempts yet" className="mt-6 py-8" />
      )}
    </div>
  );
}
