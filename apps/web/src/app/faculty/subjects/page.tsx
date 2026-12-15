import Link from "next/link";
import { BookOpen, Layers, FileVideo, Users, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { mySubjects } from "@/lib/faculty/guard";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export default async function SubjectsPage({ searchParams }: PageProps<"/faculty/subjects">) {
  const sp = await searchParams;
  const q = String(sp.q ?? "").toLowerCase();
  const rows = await mySubjects();
  const supabase = await createClient();
  const subjectIds = [...new Set(rows.map((r) => r.subject.id))];

  // Counts: chapters, published content, students per subject
  const [{ data: chapters }, { data: items }] = await Promise.all([
    subjectIds.length ? supabase.from("chapters").select("id, module:modules!inner(subject_id)").in("module.subject_id", subjectIds) : Promise.resolve({ data: [] as { id: string; module: { subject_id: string } | null }[] }),
    subjectIds.length ? supabase.from("content_items").select("id, published_at, chapter:chapters!inner(module:modules!inner(subject_id))").is("deleted_at", null).in("chapter.module.subject_id", subjectIds) : Promise.resolve({ data: [] as { id: string; published_at: string | null; chapter: { module: { subject_id: string } | null } | null }[] }),
  ]);
  const chapterCount = new Map<string, number>();
  (chapters ?? []).forEach((c) => { const s = c.module?.subject_id; if (s) chapterCount.set(s, (chapterCount.get(s) ?? 0) + 1); });
  const contentCount = new Map<string, { total: number; published: number }>();
  (items ?? []).forEach((i) => { const s = i.chapter?.module?.subject_id; if (!s) return; const c = contentCount.get(s) ?? { total: 0, published: 0 }; c.total++; if (i.published_at) c.published++; contentCount.set(s, c); });
  const studentCount = new Map<string, number>();
  await Promise.all(rows.map(async (r) => {
    let q2 = supabase.from("enrolments").select("id", { count: "exact", head: true }).eq("program_id", r.subject.program_id).not("status", "in", "(WITHDRAWN,SUSPENDED)");
    if (r.batch_id) q2 = q2.eq("batch_id", r.batch_id);
    const { count } = await q2;
    studentCount.set(r.sfId, count ?? 0);
  }));

  const filtered = rows.filter((r) => !q || `${r.subject.code} ${r.subject.name} ${r.batch?.intake_label ?? ""} ${r.subject.program?.code ?? ""}`.toLowerCase().includes(q));

  return (
    <div>
      <PageHeader title="My Subjects" subtitle="Subjects assigned to you. Open one to manage modules, chapters, content, quizzes and unlock rules." icon={BookOpen} image="/brand/ssu-iconic-building-wide.webp" crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Subjects" }]} />
      <form className="mb-4 max-w-sm"><Input name="q" defaultValue={q} placeholder="Search subject, code, batch…" aria-label="Search subjects" /></form>
      {filtered.length === 0 ? (
        <EmptyState icon={BookOpen} title="No subjects assigned" description="Ask the OL Cell (Admin → Subjects) to assign you to a subject and batch." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((r) => {
            const cc = contentCount.get(r.subject.id) ?? { total: 0, published: 0 };
            return (
              <Link key={r.sfId} href={`/faculty/subjects/${r.subject.id}${r.batch_id ? `?batch=${r.batch_id}` : ""}`} className="group ssu-card overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-lg">
                <div className="relative h-24 bg-gradient-to-br from-maroon-dark to-maroon p-4 text-white">
                  <div className="text-xs font-semibold uppercase tracking-wider text-gold-light">{r.subject.program?.code} · Sem {r.subject.semester?.number ?? "—"}</div>
                  <div className="mt-1 truncate font-display text-lg font-semibold">{r.subject.name}</div>
                  <Badge variant="gold" className="absolute right-3 top-3">{r.subject.code}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2 p-4 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1"><Layers className="h-3.5 w-3.5" /> {chapterCount.get(r.subject.id) ?? 0} chapters</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1"><FileVideo className="h-3.5 w-3.5" /> {cc.published}/{cc.total} published</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1"><Users className="h-3.5 w-3.5" /> {studentCount.get(r.sfId) ?? 0} students</span>
                  <span className="ml-auto inline-flex items-center gap-1 text-primary">{r.batch?.intake_label ?? "All batches"} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
