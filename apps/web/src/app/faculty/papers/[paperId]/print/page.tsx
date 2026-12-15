import { notFound } from "next/navigation";
import Image from "next/image";
import { loadPaperBuilder } from "../../data";

/** Printable paper (opened in a new tab; use the browser's Print → PDF). */
export default async function PaperPrintPage({ params }: PageProps<"/faculty/papers/[paperId]/print">) {
  const { paperId } = await params;
  const data = await loadPaperBuilder(paperId);
  if (!data.paper) notFound();
  const p = data.paper;
  const subject = data.subjects.find((s) => s.id === p.subject_id);
  return (
    <div className="mx-auto max-w-3xl bg-card p-8 text-ink print:p-0">
      <style>{`@media print { nav, aside, header, .no-print { display: none !important; } body { background: white; } }`}</style>
      <div className="no-print mb-4 rounded-lg bg-muted px-3 py-2 text-right text-sm text-muted-foreground">Use Ctrl/Cmd + P to print or save as PDF</div>
      <header className="mb-6 flex items-center gap-4 border-b-2 border-primary pb-4">
        <Image src="/brand/ssu-logo.png" alt="Sri Sri University" width={64} height={64} className="h-16 w-16 object-contain" />
        <div>
          <div className="font-display text-xl font-semibold">Sri Sri University — Online & Distance Learning</div>
          <div className="text-sm">{subject?.code} · {subject?.name}</div>
          <div className="text-lg font-semibold">{p.title}</div>
          <div className="text-sm">Set {p.set_no} · Maximum marks: {p.total_marks}{p.locked ? " · Locked" : " · DRAFT"}</div>
        </div>
      </header>
      <ol className="mb-6 list-decimal pl-5 text-sm">
        <li>Answer all questions unless stated otherwise in a section.</li>
        <li>Marks for each question are indicated in brackets.</li>
        <li>Objective questions are auto-graded in the exam engine; subjective answers are evaluated with the rubric.</li>
      </ol>
      {p.sections.map((s, si) => {
        const qs = (p.layout[si] ?? []).map((id) => data.questions[id]).filter(Boolean);
        return (
          <section key={si} className="mb-6 break-inside-avoid">
            <h2 className="mb-2 border-b pb-1 font-semibold">{s.title} <span className="float-right text-sm font-normal">{qs.length} × {s.marks_each} = {qs.length * s.marks_each} marks</span></h2>
            <ol className="space-y-3">
              {qs.map((q, qi) => (
                <li key={q.id} className="flex gap-2 text-sm">
                  <span className="w-6 shrink-0 font-semibold">{qi + 1}.</span>
                  <div className="flex-1">
                    <div>{q.text} <span className="text-xs">[{s.marks_each}]</span></div>
                    {q.options.length ? <ol className="mt-1 grid gap-0.5 sm:grid-cols-2">{q.options.map((o) => <li key={o.key}>({o.key}) {o.text}</li>)}</ol> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
      <footer className="mt-8 border-t pt-2 text-center text-xs text-muted-foreground">Generated {p.generated_at ? new Date(p.generated_at).toLocaleString("en-IN") : ""} · Paper {p.id.slice(0, 8)} · Set {p.set_no}</footer>
    </div>
  );
}
