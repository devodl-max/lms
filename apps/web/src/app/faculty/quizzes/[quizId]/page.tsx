import { notFound } from "next/navigation";
import { ListChecks, Users, Percent, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { mySubjectIds } from "@/lib/faculty/guard";
import { isCorrect, type QuestionAnswer, type QuestionBody } from "@/lib/faculty/questions";
import { PageHeader, StatCard, Section, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { loadBuilderData } from "../data";
import { QuizBuilder } from "../quiz-builder";
import { AttemptCharts } from "./attempt-charts";
import { fmtDateTime } from "@/lib/utils";

export default async function QuizPage({ params }: PageProps<"/faculty/quizzes/[quizId]">) {
  const { quizId } = await params;
  const data = await loadBuilderData(quizId);
  const ids = await mySubjectIds();
  if (!data.quiz || !ids.includes(data.quiz.subject_id ?? "")) notFound();
  const supabase = await createClient();
  const { data: attempts } = await supabase.from("quiz_attempts").select("id, student_id, started_at, submitted_at, score, max_score, passed, question_ids, answers, student:profiles(full_name)").eq("quiz_id", quizId).not("submitted_at", "is", null).order("submitted_at", { ascending: false }).limit(2000);
  const rows = attempts ?? [];
  const pct = rows.map((a) => (a.max_score ? (Number(a.score ?? 0) / Number(a.max_score)) * 100 : 0));
  const avg = pct.length ? pct.reduce((s, v) => s + v, 0) / pct.length : 0;
  const passRate = rows.length ? (rows.filter((a) => a.passed).length / rows.length) * 100 : 0;
  const buckets = ["0-20%", "20-40%", "40-60%", "60-80%", "80-100%"].map((bucket, i) => ({ bucket, count: pct.filter((v) => v >= i * 20 && (i === 4 ? v <= 100 : v < (i + 1) * 20)).length }));

  // Per-question difficulty from attempts
  const qIds = [...new Set(rows.flatMap((a) => a.question_ids ?? []))].slice(0, 300);
  const { data: qs } = qIds.length ? await supabase.from("question_bank").select("id, type, body, answer").in("id", qIds) : { data: [] as never[] };
  const perQuestion = (qs ?? []).map((q) => {
    let n = 0, ok = 0;
    rows.forEach((a) => { if (!(a.question_ids ?? []).includes(q.id)) return; const res = isCorrect(q.type, q.answer as QuestionAnswer | null, (a.answers as Record<string, unknown> | null)?.[q.id]); if (res === null) return; n++; if (res) ok++; });
    return { id: q.id, text: (q.body as QuestionBody).text.slice(0, 90), type: q.type, attempts: n, correct: n ? Math.round((ok / n) * 100) : 0 };
  }).filter((q) => q.attempts > 0).sort((a, b) => a.correct - b.correct);

  return (
    <div>
      <PageHeader title={data.quiz.title ?? "Quiz"} subtitle={data.quiz.published ? "Published — students can attempt it." : "Draft — not visible to students."} icon={ListChecks} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Quizzes", href: "/faculty/quizzes" }, { label: "Edit" }]} actions={data.quiz.published ? <Badge variant="gold">Published</Badge> : <Badge variant="muted">Draft</Badge>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Attempts" value={rows.length} icon={Users} />
        <StatCard label="Average score" value={`${avg.toFixed(0)}%`} icon={Percent} tone="gold" />
        <StatCard label="Pass rate" value={`${passRate.toFixed(0)}%`} icon={Trophy} tone="green" />
        <StatCard label="Unique students" value={new Set(rows.map((a) => a.student_id)).size} icon={Users} tone="muted" />
      </div>
      <Tabs defaultValue="builder">
        <TabsList><TabsTrigger value="builder">Builder</TabsTrigger><TabsTrigger value="analytics">Attempt analytics</TabsTrigger></TabsList>
        <TabsContent value="builder"><QuizBuilder data={data} /></TabsContent>
        <TabsContent value="analytics">
          {rows.length === 0 ? <EmptyState icon={ListChecks} title="No attempts yet" description="Analytics appear once students submit attempts." /> : (
            <div className="space-y-6">
              <AttemptCharts buckets={buckets} perQuestion={perQuestion.map((q) => ({ name: q.text.slice(0, 28), correct: q.correct }))} />
              <Section title="Per-question difficulty" description="Lowest correct-rate first (hardest questions).">
                <Table><THead><TR><TH>Question</TH><TH>Type</TH><TH>Answered</TH><TH>Correct</TH></TR></THead><TBody>{perQuestion.map((q) => <TR key={q.id}><TD>{q.text}</TD><TD><Badge variant="muted">{q.type}</Badge></TD><TD>{q.attempts}</TD><TD><span className={q.correct < 40 ? "font-semibold text-destructive" : q.correct > 80 ? "text-green" : ""}>{q.correct}%</span></TD></TR>)}</TBody></Table>
              </Section>
              <Section title="Recent attempts">
                <Table><THead><TR><TH>Student</TH><TH>Submitted</TH><TH>Score</TH><TH>Result</TH></TR></THead><TBody>{rows.slice(0, 50).map((a) => <TR key={a.id}><TD>{a.student?.full_name ?? a.student_id.slice(0, 8)}</TD><TD className="text-xs text-muted-foreground">{fmtDateTime(a.submitted_at)}</TD><TD>{a.score ?? 0} / {a.max_score ?? 0}</TD><TD>{a.passed ? <Badge variant="success">Pass</Badge> : <Badge variant="destructive">Fail</Badge>}</TD></TR>)}</TBody></Table>
              </Section>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
