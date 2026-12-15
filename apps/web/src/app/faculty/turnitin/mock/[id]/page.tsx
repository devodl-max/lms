import { notFound } from "next/navigation";
import { ShieldCheck, Globe, FileText, GraduationCap } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireFaculty } from "@/lib/faculty/guard";
import { PageHeader, StatCard } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { cn, fmtDateTime } from "@/lib/utils";

const SOURCES = [
  { name: "Wikipedia — topic overview", kind: "internet", icon: Globe },
  { name: "SSU student paper, 2025 batch", kind: "student", icon: GraduationCap },
  { name: "Open-access journal article", kind: "publication", icon: FileText },
  { name: "Course handbook (SSU ODL)", kind: "internet", icon: Globe },
];
const PARAS = [
  "Open and distance learning expands access to higher education by removing geographic and temporal barriers. Learners engage with structured content, live sessions and assessments through a learning management system.",
  "Continuous evaluation combines chapter quizzes, assignments, forum participation and attendance into an internal score, while term-end examinations contribute the external component as configured for the programme.",
  "Rubric-based grading improves transparency: each criterion carries a maximum mark and students receive criterion-level feedback alongside the overall grade.",
  "Academic integrity tools compare a submission against internet sources, publications and prior student work, producing a similarity index that faculty interpret in context before taking any action.",
  "The platform records who viewed what and when, enabling faculty analytics on content consumption, learner velocity and dropout risk so that mentors can intervene early.",
];

/** Mock Turnitin similarity report. Deterministic from the submission id so repeated opens agree with the stored score. */
export default async function TurnitinMockPage({ params }: PageProps<"/faculty/turnitin/mock/[id]">) {
  await requireFaculty();
  const { id } = await params;
  const supabase = await createClient();
  // The link may carry the submission id or the Turnitin report id stored in similarity_report_url.
  const cols = "id, submitted_at, similarity_score, attempt_no, student:profiles!submissions_student_id_fkey(full_name), assignment:assignments(title, subject:subjects(code))";
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const { data: sub } = isUuid
    ? await supabase.from("submissions").select(cols).eq("id", id).maybeSingle()
    : await supabase.from("submissions").select(cols).eq("similarity_report_url", `/faculty/turnitin/mock/${id}`).limit(1).maybeSingle();
  if (!sub) notFound();
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const score = sub.similarity_score != null ? Number(sub.similarity_score) : h % 61;
  const picks = SOURCES.map((s, i) => ({ ...s, pct: Math.max(1, Math.round((score * ((h >> (i * 3)) % 7 + 1)) / 16)) })).sort((a, b) => b.pct - a.pct).slice(0, score > 10 ? 4 : 2);
  const tone = score >= 40 ? "text-destructive" : score >= 25 ? "text-gold" : "text-green";
  const tint = ["bg-destructive/15", "bg-gold/30", "bg-primary/15", "bg-green/15"];

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Similarity report (mock)" subtitle={`${sub.assignment?.subject?.code ?? ""} · ${sub.assignment?.title ?? ""} · ${sub.student?.full_name ?? "Student"} · attempt #${sub.attempt_no} · ${fmtDateTime(sub.submitted_at)}`} icon={ShieldCheck} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Assignments", href: "/faculty/assignments" }, { label: "Turnitin report" }]} actions={<Badge variant="gold">ADAPTER_TURNITIN=mock</Badge>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Similarity index" value={<span className={tone}>{score}%</span>} icon={ShieldCheck} />
        <StatCard label="Internet sources" value={picks.filter((p) => p.kind === "internet").length} icon={Globe} tone="muted" />
        <StatCard label="Publications" value={picks.filter((p) => p.kind === "publication").length} icon={FileText} tone="muted" />
        <StatCard label="Student papers" value={picks.filter((p) => p.kind === "student").length} icon={GraduationCap} tone="muted" />
      </div>
      <div className="grid gap-6 md:grid-cols-[1fr_300px]">
        <article className="ssu-card space-y-4 p-6 leading-relaxed">
          {PARAS.map((p, i) => {
            const src = picks[i % picks.length];
            const words = p.split(" ");
            const cut = Math.round(words.length * Math.min(0.9, score / 100 + 0.1));
            const start = (h >> (i * 2)) % Math.max(1, words.length - cut);
            return (
              <p key={i}>
                {words.slice(0, start).join(" ")}{" "}
                <mark className={cn("rounded px-0.5", tint[picks.indexOf(src) % tint.length])} title={src.name}>{words.slice(start, start + cut).join(" ")}<sup className="ml-0.5 text-[10px] font-bold">{picks.indexOf(src) + 1}</sup></mark>{" "}
                {words.slice(start + cut).join(" ")}
              </p>
            );
          })}
        </article>
        <aside className="ssu-card p-4">
          <h3 className="mb-3 font-display text-lg font-semibold">Matched sources</h3>
          <ol className="space-y-2">
            {picks.map((s, i) => (
              <li key={s.name} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                <span className={cn("flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold", tint[i % tint.length])}>{i + 1}</span>
                <s.icon className="h-4 w-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <b>{s.pct}%</b>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-muted-foreground">This page simulates the Turnitin viewer. With <code>ADAPTER_TURNITIN=turnitin</code> the stored report URL points to the real Turnitin viewer instead.</p>
        </aside>
      </div>
    </div>
  );
}
