import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { mySubjects, subjectStudentIds } from "@/lib/faculty/guard";
import { PageHeader, StatCard, LinkButton } from "@/components/ui/blocks";
import { Layers, FileVideo, Users, Target, MessagesSquare } from "lucide-react";
import { ContentManager } from "./content-manager";
import { loadContentManager } from "./load";
import { loadCoverage } from "@/lib/coverage/load";
import { completeShare } from "@/lib/coverage/rules";
import { Quadrants, QuadrantLegend } from "@/components/coverage/quadrants";

export default async function SubjectContentPage({ params, searchParams }: PageProps<"/faculty/subjects/[subjectId]">) {
  const { subjectId } = await params;
  const sp = await searchParams;
  const rows = (await mySubjects()).filter((r) => r.subject.id === subjectId);
  if (rows.length === 0) notFound();
  const subject = rows[0].subject;
  const batchId = typeof sp.batch === "string" ? sp.batch : rows[0].batch_id;
  const data = await loadContentManager(subject, batchId, await subjectStudentIds(subjectId, batchId));
  const [coverage] = await loadCoverage({ subjectIds: [subjectId] });
  const chapterCount = data.modules.reduce((s, m) => s + m.chapters.length, 0);
  const items = data.modules.flatMap((m) => m.chapters.flatMap((c) => c.items));

  return (
    <div>
      <PageHeader title={subject.name} subtitle={`${subject.code} · ${subject.program?.code ?? ""} · Semester ${subject.semester?.number ?? "—"}${rows[0].batch ? ` · ${rows[0].batch.intake_label}` : ""}`} icon={BookOpen} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Subjects", href: "/faculty/subjects" }, { label: subject.code }]} actions={<><LinkButton href={`/faculty/subjects/${subjectId}/outcomes`} variant="outline" size="sm"><Target /> CO / PO</LinkButton><LinkButton href={`/faculty/forums?subject=${subjectId}`} variant="outline" size="sm"><MessagesSquare /> Forum</LinkButton></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Modules" value={data.modules.length} icon={Layers} />
        <StatCard label="Chapters" value={chapterCount} icon={BookOpen} tone="gold" />
        <StatCard label="Published / total" value={`${items.filter((i) => i.published_at).length} / ${items.length}`} icon={FileVideo} tone="green" />
        <StatCard label="Students" value={data.students.length} icon={Users} tone="muted" />
      </div>
      {coverage ? (
        <details className="ssu-card mb-6 p-4" open={completeShare(coverage.modules.map((m) => m.counts)) < 100} data-testid="subject-coverage">
          <summary className="cursor-pointer font-semibold">Four quadrants · {completeShare(coverage.modules.map((m) => m.counts))}% of modules complete</summary>
          <div className="mt-3 space-y-2"><QuadrantLegend /><ul className="grid gap-1.5 md:grid-cols-2">{coverage.modules.map((m) => <li key={m.id} className="flex items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{m.order}. {m.title}</span><Quadrants counts={m.counts} size="sm" /></li>)}</ul></div>
        </details>
      ) : null}
      <ContentManager data={data} />
    </div>
  );
}
