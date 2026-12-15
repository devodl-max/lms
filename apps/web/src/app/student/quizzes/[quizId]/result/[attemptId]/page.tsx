import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Award, CheckCircle2, XCircle, Sparkles, Repeat, ArrowLeft, MinusCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getStudentContext, tryAdmin } from "../../../../_lib/data";
import { isCorrect, type QuestionBody } from "../../../../_lib/quiz";
import { ProgressRing } from "../../../../_components/progress-ring";
import { Pill } from "../../../../_components/misc";

function show(type: string, body: QuestionBody, v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (type === "mcq" || type === "true_false") return (body.options ?? []).find((o) => o.key.toLowerCase() === String(v).toLowerCase())?.text ?? String(v);
  if (type === "match" && v && typeof v === "object") return Object.entries(v as Record<string, string>).map(([l, r]) => `${l} → ${r}`).join("; ");
  return String(v);
}

export default async function QuizResultPage({ params }: PageProps<"/student/quizzes/[quizId]/result/[attemptId]">) {
  const { quizId, attemptId } = await params;
  const { user } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: quiz }, { data: attempt }] = await Promise.all([
    supabase.from("quizzes").select("id, title, pass_percent, attempts_allowed, chapter_id, subject_id").eq("id", quizId).maybeSingle(),
    supabase.from("quiz_attempts").select("*").eq("id", attemptId).eq("student_id", user.id).maybeSingle(),
  ]);
  if (!quiz || !attempt) notFound();
  if (!attempt.submitted_at) redirect(`/student/quizzes/${quizId}/attempt/${attemptId}`);
  const ids = attempt.question_ids ?? [];
  const admin = tryAdmin();
  const { data: qs } = admin && ids.length ? await admin.from("question_bank").select("id, type, marks, body, answer, tags, chapter_id").in("id", ids) : { data: [] as never[] };
  const byId = new Map((qs ?? []).map((q) => [q.id, q] as const));
  const answers = (attempt.answers ?? {}) as Record<string, unknown>;
  const rows = ids.map((id) => byId.get(id)).filter(Boolean).map((q) => ({ q: q!, given: answers[q!.id], ok: isCorrect(q!.type, q!.answer, answers[q!.id]) }));
  const pctv = attempt.max_score ? Math.round((Number(attempt.score) / Number(attempt.max_score)) * 100) : 0;

  // Revise these chapters: chapters (and tags) of wrong answers
  const wrong = rows.filter((r) => r.ok === false);
  const chapterIds = Array.from(new Set(wrong.map((r) => r.q.chapter_id).filter(Boolean))) as string[];
  const { data: chapters } = chapterIds.length ? await supabase.from("chapters").select("id, title, module_id").in("id", chapterIds) : { data: [] as { id: string; title: string; module_id: string }[] };
  let subjectId = quiz.subject_id;
  if (!subjectId) {
    const { data: ch } = await supabase.from("chapters").select("module_id").eq("id", quiz.chapter_id ?? "").maybeSingle();
    const { data: m } = ch ? await supabase.from("modules").select("subject_id").eq("id", ch.module_id).maybeSingle() : { data: null };
    subjectId = m?.subject_id ?? null;
  }
  const tagsByChapter = new Map<string, Set<string>>();
  for (const r of wrong) if (r.q.chapter_id) tagsByChapter.set(r.q.chapter_id, new Set([...(tagsByChapter.get(r.q.chapter_id) ?? []), ...(r.q.tags ?? [])]));
  const { count: used } = await supabase.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("quiz_id", quizId).eq("student_id", user.id).not("submitted_at", "is", null);
  const { data: badges } = await supabase.from("badges").select("key, label, awarded_at").eq("student_id", user.id).gte("awarded_at", new Date(Date.now() - 60_000).toISOString());

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={attempt.passed ? "Quiz passed!" : "Quiz result"} subtitle={quiz.title} icon={Award} />
      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-center gap-6 py-6">
          <ProgressRing value={pctv} size={120} stroke={12} tone={attempt.passed ? "green" : "maroon"} label={<span>{pctv}%</span>} sub={`${attempt.score}/${attempt.max_score}`} />
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2 text-lg font-semibold">{attempt.passed ? <><CheckCircle2 className="h-6 w-6 text-green" /> Passed</> : <><XCircle className="h-6 w-6 text-destructive" /> Below pass mark</>}<Pill>Pass {quiz.pass_percent}%</Pill></div>
            <p className="text-sm text-muted-foreground">{rows.filter((r) => r.ok).length} correct · {wrong.length} wrong · {rows.filter((r) => r.ok === null).length} to be reviewed by faculty</p>
            {badges?.length ? <div className="flex flex-wrap gap-1">{badges.map((b) => <Pill key={b.key} tone="gold"><Sparkles className="h-3 w-3" /> New badge: {b.label}</Pill>)}</div> : null}
            <div className="flex flex-wrap gap-2 pt-1">
              {subjectId ? <LinkButton href={`/student/subjects/${subjectId}`} variant="outline" size="sm"><ArrowLeft /> Back to subject</LinkButton> : null}
              {!attempt.passed && (used ?? 0) < quiz.attempts_allowed ? <LinkButton href={`/student/quizzes/${quizId}`} size="sm"><Repeat /> Try again ({quiz.attempts_allowed - (used ?? 0)} left)</LinkButton> : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {chapters?.length ? (
        <div className="mb-6 rounded-2xl border border-gold/50 bg-gold/10 p-4">
          <div className="mb-2 flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-gold" /> Revise these chapters</div>
          <div className="flex flex-wrap gap-2">
            {chapters.map((c) => (
              <Link key={c.id} href={`/student/subjects/${subjectId}/chapters/${c.id}`} className="rounded-xl border bg-card px-3 py-2 text-sm hover:bg-muted">
                <div className="font-medium">{c.title}</div>
                {tagsByChapter.get(c.id)?.size ? <div className="text-[11px] text-muted-foreground">{Array.from(tagsByChapter.get(c.id)!).join(", ")}</div> : null}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {rows.map((r, i) => {
          const body = (r.q.body ?? {}) as QuestionBody;
          return (
            <div key={r.q.id} className={cn("rounded-2xl border bg-card p-4", r.ok === true && "border-green/40", r.ok === false && "border-destructive/40")}>
              <div className="flex items-start gap-3">
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white", r.ok === true ? "bg-green" : r.ok === false ? "bg-destructive" : "bg-muted-foreground")}>{r.ok === true ? <CheckCircle2 className="h-4 w-4" /> : r.ok === false ? <XCircle className="h-4 w-4" /> : <MinusCircle className="h-4 w-4" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{i + 1}. {body.text}</p>
                  <p className="mt-1 text-sm"><span className="text-muted-foreground">Your answer:</span> {show(r.q.type, body, r.given)}</p>
                  {r.ok === null ? <p className="text-xs text-muted-foreground">Long answers are reviewed by faculty and do not count towards the auto score.</p> : null}
                  {r.ok === false && r.q.tags?.length ? <div className="mt-1 flex flex-wrap gap-1">{r.q.tags.map((t) => <Pill key={t} tone="gold">{t}</Pill>)}</div> : null}
                </div>
                <span className="text-xs text-muted-foreground">{r.ok ? r.q.marks : 0}/{r.q.marks}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
