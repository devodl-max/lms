import { Library } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, StatCard } from "@/components/ui/blocks";
import { ListChecks, Tag, Layers } from "lucide-react";
import { QuestionBank, type QBData } from "./question-bank";
import type { QuestionAnswer, QuestionBody } from "@/lib/faculty/questions";

export default async function QuestionsPage({ searchParams }: PageProps<"/faculty/questions">) {
  const sp = await searchParams;
  const subjects = await myDistinctSubjects();
  const supabase = await createClient();
  const subjectIds = subjects.map((s) => s.id);
  const filters = { subject: typeof sp.subject === "string" ? sp.subject : "", chapter: typeof sp.chapter === "string" ? sp.chapter : "", type: typeof sp.type === "string" ? sp.type : "", difficulty: typeof sp.difficulty === "string" ? sp.difficulty : "", q: typeof sp.q === "string" ? sp.q : "" };

  const { data: chapters } = subjectIds.length ? await supabase.from("chapters").select("id, title, order, module:modules!inner(subject_id, title, order)").in("module.subject_id", subjectIds) : { data: [] as never[] };
  let query = supabase.from("question_bank").select("id, subject_id, chapter_id, type, difficulty, body, answer, marks, tags, created_at").is("deleted_at", null).eq("exam_only", false).order("created_at", { ascending: false }).limit(500);
  query = filters.subject ? query.eq("subject_id", filters.subject) : query.in("subject_id", subjectIds.length ? subjectIds : ["00000000-0000-0000-0000-000000000000"]);
  if (filters.chapter) query = query.eq("chapter_id", filters.chapter);
  if (filters.type) query = query.eq("type", filters.type as never);
  if (filters.difficulty) query = query.eq("difficulty", filters.difficulty);
  if (filters.q) query = query.or(`body->>text.ilike.%${filters.q.replace(/[,%]/g, "")}%,tags.cs.{${filters.q.replace(/[,{}]/g, "")}}`);
  const { data: questions } = await query;

  const data: QBData = {
    subjects: subjects.map((s) => ({ id: s.id, code: s.code, name: s.name })),
    chapters: (chapters ?? []).sort((a, b) => (a.module?.order ?? 0) - (b.module?.order ?? 0) || a.order - b.order).map((c) => ({ id: c.id, title: c.title, subject_id: c.module?.subject_id ?? "", module: c.module?.title ?? "" })),
    questions: (questions ?? []).map((q) => ({ ...q, body: q.body as QuestionBody, answer: (q.answer ?? {}) as QuestionAnswer, marks: Number(q.marks), tags: q.tags ?? [] })),
    filters,
  };
  const byType = data.questions.reduce<Record<string, number>>((acc, q) => { acc[q.type] = (acc[q.type] ?? 0) + 1; return acc; }, {});

  return (
    <div>
      <PageHeader title="Question Bank" subtitle="MCQ, True/False, Match, Short, Long and File-upload questions for quizzes and exam papers." icon={Library} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Question Bank" }]} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Questions (filtered)" value={data.questions.length} icon={Library} />
        <StatCard label="Objective" value={(byType.mcq ?? 0) + (byType.true_false ?? 0) + (byType.match ?? 0) + (byType.short ?? 0)} icon={ListChecks} tone="green" />
        <StatCard label="Subjective" value={(byType.long ?? 0) + (byType.file_upload ?? 0)} icon={Tag} tone="gold" />
        <StatCard label="Chapters tagged" value={new Set(data.questions.map((q) => q.chapter_id).filter(Boolean)).size} icon={Layers} tone="muted" />
      </div>
      <QuestionBank data={data} />
    </div>
  );
}
