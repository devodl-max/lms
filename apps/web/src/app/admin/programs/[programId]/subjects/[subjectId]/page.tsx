import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, Layers, FileVideo, Users, ListChecks, Plus, UserCog, Target } from "lucide-react";
import { PageHeader, StatCard, Section, EmptyState, Table, THead, TBody, TR, TH, TD, LinkButton } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { adminCtx } from "../../../../_components/p1-lib";
import { ContentManager } from "@/app/faculty/subjects/[subjectId]/content-manager";
import { loadContentManager } from "@/app/faculty/subjects/[subjectId]/load";

export const dynamic = "force-dynamic";

/** OL Cell content authoring for any subject: the same content manager faculty use (text, video, quizzes, live classes). */
export default async function AdminSubjectContentPage({ params }: { params: Promise<{ programId: string; subjectId: string }> }) {
  const { programId, subjectId } = await params;
  const { db } = await adminCtx();
  const { data: subject } = await db.from("subjects").select("id, code, name, program_id, semester_id, program:programs(code, name), semester:semesters(number)").eq("id", subjectId).maybeSingle();
  if (!subject || subject.program_id !== programId) notFound();

  const [{ data: enrolments }, { data: faculty }, { data: quizzes }] = await Promise.all([
    db.from("enrolments").select("student_id").eq("program_id", programId).not("status", "in", "(WITHDRAWN,SUSPENDED)").limit(2000),
    db.from("subject_faculty").select("faculty:profiles(full_name), batch:batches(intake_label)").eq("subject_id", subjectId),
    db.from("quizzes").select("id, title, published, is_embedded_in_video, attempts_allowed, pass_percent, chapter:chapters(title)").eq("subject_id", subjectId).order("created_at", { ascending: false }).limit(200),
  ]);
  const data = await loadContentManager(subject, null, [...new Set((enrolments ?? []).map((e) => e.student_id))]);
  const chapterCount = data.modules.reduce((s, m) => s + m.chapters.length, 0);
  const items = data.modules.flatMap((m) => m.chapters.flatMap((c) => c.items));
  const assigned = (faculty ?? []).map((f) => `${f.faculty?.full_name ?? "—"}${f.batch ? ` (${f.batch.intake_label})` : ""}`);

  return (
    <div>
      <PageHeader
        title={subject.name}
        subtitle={`${subject.code} · ${subject.program?.code ?? ""} · Semester ${subject.semester?.number ?? "—"} · authored by the OL Cell and assigned faculty`}
        icon={BookOpen}
        crumbs={[{ label: "Programs", href: "/admin/programs" }, { label: subject.program?.code ?? "Program", href: `/admin/programs/${programId}?tab=curriculum` }, { label: subject.code }]}
        actions={<><LinkButton href={`/admin/programs/${programId}/subjects/${subjectId}/outcomes`} variant="outline" size="sm"><Target /> CO / PO</LinkButton><LinkButton href={`/admin/programs/${programId}?tab=faculty`} variant="outline" size="sm"><UserCog /> Assign faculty</LinkButton></>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Faculty:</span>
        {assigned.length ? assigned.map((a) => <Badge key={a} variant="secondary">{a}</Badge>) : <Badge variant="gold">Not assigned yet</Badge>}
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Modules" value={data.modules.length} icon={Layers} />
        <StatCard label="Chapters" value={chapterCount} icon={BookOpen} tone="gold" />
        <StatCard label="Published / total" value={`${items.filter((i) => i.published_at).length} / ${items.length}`} icon={FileVideo} tone="green" />
        <StatCard label="Learners in programme" value={data.students.length} icon={Users} tone="muted" />
      </div>
      <ContentManager data={data} />

      <Section title="Quizzes" description="Chapter and subject quizzes (auto-graded). In-video checkpoints are added from a video item above." actions={<LinkButton href={`/admin/quizzes/new?subject=${subjectId}`} variant="gold" size="sm"><Plus /> New quiz</LinkButton>} className="mt-8">
        {(quizzes ?? []).length === 0 ? (
          <EmptyState icon={ListChecks} title="No quizzes yet" description="Add questions to the question bank, then build a quiz for a chapter." />
        ) : (
          <Table>
            <THead><TR><TH>Quiz</TH><TH>Chapter</TH><TH>Attempts</TH><TH>Pass %</TH><TH>Status</TH></TR></THead>
            <TBody>
              {(quizzes ?? []).map((q) => (
                <TR key={q.id}>
                  <TD><Link href={`/admin/quizzes/${q.id}`} className="font-medium text-primary hover:underline">{q.title}</Link>{q.is_embedded_in_video ? <Badge variant="muted" className="ml-2">in-video</Badge> : null}</TD>
                  <TD>{q.chapter?.title ?? "Whole subject"}</TD>
                  <TD>{q.attempts_allowed}</TD>
                  <TD>{Number(q.pass_percent)}%</TD>
                  <TD>{q.published ? <Badge variant="success">Published</Badge> : <Badge variant="muted">Draft</Badge>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Section>
    </div>
  );
}
