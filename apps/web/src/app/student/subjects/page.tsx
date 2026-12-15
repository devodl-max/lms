import Link from "next/link";
import type { DirectoryRow } from "@/lib/directory";
import Image from "next/image";
import { BookOpen, ArrowRight, GraduationCap } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Avatar } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { ProgressRing } from "../_components/progress-ring";
import { ReadOnlyBanner } from "../_components/misc";

const FALLBACK_IMAGES = ["/brand/ssu-iconic-building-wide.webp", "/brand/ssu-iconic-building-wide.webp", "/brand/ssu-iconic-building-wide.webp", "/brand/ssu-iconic-building-wide.webp"];

export default async function SubjectsPage() {
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  if (!enrolment) return <EmptyState icon={GraduationCap} title="No active enrolment" />;

  const [{ data: subjects }, { data: semesters }, { data: facultyRows }] = await Promise.all([
    supabase.from("subjects").select("id, code, name, credits, type, image_url, semester_id, description").eq("program_id", enrolment.program_id).order("code"),
    supabase.from("semesters").select("id, number").eq("program_id", enrolment.program_id).order("number"),
    supabase.from("subject_faculty").select("subject_id, faculty_id, batch_id"),
  ]);
  const semNo = new Map((semesters ?? []).map((s) => [s.id, s.number] as const));
  const visible = (subjects ?? []).filter((s) => (semNo.get(s.semester_id) ?? 99) <= enrolment.current_semester);
  const subjectIds = visible.map((s) => s.id);
  const facultyIds = Array.from(new Set((facultyRows ?? []).filter((f) => subjectIds.includes(f.subject_id)).map((f) => f.faculty_id)));

  const [{ data: faculty }, { data: modules }] = await Promise.all([
    facultyIds.length ? supabase.from("directory").select("id, full_name, photo_url").in("id", facultyIds).overrideTypes<DirectoryRow[], { merge: false }>() : Promise.resolve({ data: [] as { id: string; full_name: string; photo_url: string | null }[] }),
    subjectIds.length ? supabase.from("modules").select("id, subject_id").in("subject_id", subjectIds) : Promise.resolve({ data: [] as { id: string; subject_id: string }[] }),
  ]);
  const moduleIds = (modules ?? []).map((m) => m.id);
  const { data: chapters } = moduleIds.length ? await supabase.from("chapters").select("id, module_id").in("module_id", moduleIds) : { data: [] as { id: string; module_id: string }[] };
  const chapterIds = (chapters ?? []).map((c) => c.id);
  const [{ data: items }, { data: progress }] = await Promise.all([
    chapterIds.length ? supabase.from("content_items").select("id, chapter_id").in("chapter_id", chapterIds).not("published_at", "is", null) : Promise.resolve({ data: [] as { id: string; chapter_id: string }[] }),
    supabase.from("content_progress").select("content_item_id, completed").eq("student_id", user.id).eq("completed", true),
  ]);
  const modSub = new Map((modules ?? []).map((m) => [m.id, m.subject_id] as const));
  const chSub = new Map((chapters ?? []).map((c) => [c.id, modSub.get(c.module_id) ?? ""] as const));
  const done = new Set((progress ?? []).map((p) => p.content_item_id));
  const stats = new Map<string, { total: number; done: number }>();
  for (const it of items ?? []) {
    const sid = chSub.get(it.chapter_id) ?? "";
    const s = stats.get(sid) ?? { total: 0, done: 0 };
    s.total++;
    if (done.has(it.id)) s.done++;
    stats.set(sid, s);
  }
  const facMap = new Map((faculty ?? []).map((f) => [f.id, f] as const));
  const facFor = (sid: string) => {
    const rows = (facultyRows ?? []).filter((f) => f.subject_id === sid);
    const pick = rows.filter((r) => r.batch_id === enrolment.batch_id).concat(rows.filter((r) => r.batch_id !== enrolment.batch_id));
    return pick.map((r) => facMap.get(r.faculty_id)).filter(Boolean).slice(0, 2) as { id: string; full_name: string; photo_url: string | null }[];
  };

  const bySem = new Map<number, typeof visible>();
  for (const s of visible) {
    const n = semNo.get(s.semester_id) ?? 0;
    bySem.set(n, [...(bySem.get(n) ?? []), s]);
  }
  const semestersSorted = Array.from(bySem.keys()).sort((a, b) => b - a);

  return (
    <div>
      <PageHeader title="My subjects" subtitle={`${enrolment.program?.name ?? ""} · Semester ${enrolment.current_semester}`} icon={BookOpen} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment.status} /> : null}
      {visible.length === 0 ? <EmptyState icon={BookOpen} title="No subjects yet" description="Your subjects will appear once the semester curriculum is published." /> : null}
      {semestersSorted.map((n) => (
        <Section key={n} title={`Semester ${n}`} description={n === enrolment.current_semester ? "Current semester" : "Completed semester (view only)"}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(bySem.get(n) ?? []).map((s, i) => {
              const st = stats.get(s.id) ?? { total: 0, done: 0 };
              const pctv = st.total ? Math.round((st.done / st.total) * 100) : 0;
              const fac = facFor(s.id);
              return (
                <Link key={s.id} href={`/student/subjects/${s.id}`} className="group relative block overflow-hidden rounded-2xl border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="relative h-32 w-full bg-gradient-to-br from-maroon-dark to-maroon">
                    <Image src={s.image_url || FALLBACK_IMAGES[i % FALLBACK_IMAGES.length]} alt="" fill sizes="(max-width:768px) 100vw, 33vw" className="object-cover opacity-60 transition-transform group-hover:scale-105 decorative" />
                    <div className="absolute left-3 top-3 flex gap-1">
                      <Badge variant="gold">{s.code}</Badge>
                      <Badge variant="secondary" className="capitalize">{s.type}</Badge>
                    </div>
                    <div className="absolute bottom-3 right-3 rounded-full bg-white/95 p-1 shadow">
                      <ProgressRing value={pctv} size={48} stroke={6} tone={pctv >= 100 ? "green" : "maroon"} label={<span className="text-[10px]">{pctv}%</span>} />
                    </div>
                    <div className="absolute bottom-3 left-3 flex -space-x-2">
                      {fac.map((f) => <Avatar key={f.id} src={f.photo_url} name={f.full_name} size="sm" className="ring-2 ring-white" />)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 p-4">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{s.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{fac.map((f) => f.full_name).join(", ") || "Faculty to be assigned"} · {s.credits} credits</div>
                    </div>
                    <ArrowRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary")} />
                  </div>
                </Link>
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );
}
