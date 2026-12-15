import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { mySubjects, subjectStudentIds } from "@/lib/faculty/guard";
import { PageHeader, StatCard } from "@/components/ui/blocks";
import { Layers, FileVideo, Users } from "lucide-react";
import { ContentManager } from "./content-manager";
import { loadContentManager } from "./load";

export default async function SubjectContentPage({ params, searchParams }: PageProps<"/faculty/subjects/[subjectId]">) {
  const { subjectId } = await params;
  const sp = await searchParams;
  const rows = (await mySubjects()).filter((r) => r.subject.id === subjectId);
  if (rows.length === 0) notFound();
  const subject = rows[0].subject;
  const batchId = typeof sp.batch === "string" ? sp.batch : rows[0].batch_id;
  const data = await loadContentManager(subject, batchId, await subjectStudentIds(subjectId, batchId));
  const chapterCount = data.modules.reduce((s, m) => s + m.chapters.length, 0);
  const items = data.modules.flatMap((m) => m.chapters.flatMap((c) => c.items));

  return (
    <div>
      <PageHeader title={subject.name} subtitle={`${subject.code} · ${subject.program?.code ?? ""} · Semester ${subject.semester?.number ?? "—"}${rows[0].batch ? ` · ${rows[0].batch.intake_label}` : ""}`} icon={BookOpen} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Subjects", href: "/faculty/subjects" }, { label: subject.code }]} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Modules" value={data.modules.length} icon={Layers} />
        <StatCard label="Chapters" value={chapterCount} icon={BookOpen} tone="gold" />
        <StatCard label="Published / total" value={`${items.filter((i) => i.published_at).length} / ${items.length}`} icon={FileVideo} tone="green" />
        <StatCard label="Students" value={data.students.length} icon={Users} tone="muted" />
      </div>
      <ContentManager data={data} />
    </div>
  );
}
