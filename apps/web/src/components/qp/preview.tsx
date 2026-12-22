import Image from "next/image";
import { Check, FileCheck2, Send, ShieldCheck, Undo2, Pencil, type LucideIcon } from "lucide-react";
import { cn, fmtDateTime } from "@/lib/utils";
import { paperMarks, QP_STATUS, QP_STEPS, sectionMarks, sectionRule, type QpPaper, type QpStatus } from "@/lib/qp-rules";

/** The paper as it will be printed. `showKey` adds answers for the teacher, evaluator and super admin. */
export function PaperPreview({ paper, subject, outcomes, showKey }: { paper: QpPaper; subject: { code: string; name: string; program: string; semester: number | null }; outcomes: { id: string; code: string }[]; showKey?: boolean }) {
  const co = new Map(outcomes.map((o) => [o.id, o.code]));
  const startAt = paper.sections.map((_, i) => paper.sections.slice(0, i).reduce((a, x) => a + x.questions.length, 0));
  return (
    <article data-testid="paper-preview" className="rounded-2xl border bg-card p-6 text-sm sm:p-8 print:border-0 print:p-0">
      <header className="mb-5 border-b-2 border-foreground/70 pb-4 text-center">
        <Image src="/brand/ssu-logo.png" alt="" width={56} height={56} className="mx-auto mb-2 h-14 w-14 rounded-full object-contain" />
        <div className="font-display text-xl font-semibold">Sri Sri University</div>
        <div className="text-xs uppercase tracking-widest">Online Learning</div>
        <div className="mt-2 text-base font-semibold">{paper.title || "Untitled paper"}</div>
        <div>{subject.program}{subject.semester ? ` · Semester ${subject.semester}` : ""}</div>
        <div className="font-semibold">{subject.code} · {subject.name}</div>
        <div className="mt-3 flex justify-between font-semibold"><span>Time: {paper.duration_minutes >= 60 ? `${Math.floor(paper.duration_minutes / 60)} h${paper.duration_minutes % 60 ? ` ${paper.duration_minutes % 60} min` : ""}` : `${paper.duration_minutes} min`}</span><span data-testid="paper-total">Maximum marks: {paperMarks(paper)}</span></div>
      </header>
      {paper.instructions.trim() ? <section className="mb-5"><h3 className="mb-1 font-sans font-semibold">Instructions</h3><p className="whitespace-pre-wrap">{paper.instructions}</p></section> : null}
      {paper.sections.map((s, i) => (
        <section key={i} className="mb-6">
          <h3 className="text-center font-sans text-base font-bold uppercase">{s.title || `Section ${String.fromCharCode(65 + i)}`}</h3>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b pb-1 text-xs"><span className="italic">{sectionRule(s)}.{s.instructions.trim() ? ` ${s.instructions}` : ""}</span><span className="font-semibold">{sectionMarks(s)} marks</span></div>
          <ol className="space-y-4">
            {s.questions.map((q, j) => {
              const n = startAt[i] + j + 1;
              return (
                <li key={j} className="flex gap-3 break-inside-avoid">
                  <span className="w-6 shrink-0 text-right font-semibold">{n}.</span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap">{q.text || <span className="text-muted-foreground">(question not written yet)</span>}</p>
                    {q.type === "objective" ? <ol className="mt-1.5 grid gap-1 sm:grid-cols-2">{q.options.map((o) => <li key={o.id} className={cn(showKey && q.correct.includes(o.id) && "font-semibold text-green")}>({o.id}) {o.text}{showKey && q.correct.includes(o.id) ? <Check className="ml-1 inline h-3.5 w-3.5" aria-label="correct" /> : null}</li>)}</ol> : null}
                    {showKey && q.type === "subjective" && q.model_answer.trim() ? <p className="mt-1.5 rounded-lg bg-green/10 p-2 text-xs"><b>Model answer:</b> {q.model_answer}</p> : null}
                  </div>
                  <span className="w-20 shrink-0 text-right text-xs"><b className="text-sm">[{q.marks || 0}]</b><br /><span className="text-muted-foreground">{q.co_id ? co.get(q.co_id) ?? "" : "no CO"}</span></span>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <footer className="border-t pt-2 text-center text-xs text-muted-foreground">End of paper</footer>
    </article>
  );
}

const EVENT: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  created: { label: "started the paper", icon: Pencil, tone: "bg-muted" }, submitted: { label: "sent it for evaluation", icon: Send, tone: "bg-gold/20" },
  returned: { label: "sent it back", icon: Undo2, tone: "bg-destructive/10 text-destructive" }, evaluated: { label: "approved the evaluation", icon: FileCheck2, tone: "bg-green/10 text-green" }, approved: { label: "gave final approval", icon: ShieldCheck, tone: "bg-green/10 text-green" },
};

export function PaperTrail({ status, events }: { status: QpStatus; events: { action: string; remarks: string | null; version: number | null; created_at: string; by: string }[] }) {
  const step = QP_STATUS[status].step;
  return (
    <div className="ssu-card p-4">
      <ol className="mb-4 grid grid-cols-4 gap-1" aria-label={`Status: ${QP_STATUS[status].label}`}>
        {QP_STEPS.map((s, i) => <li key={s} className="text-center text-[11px]"><span className={cn("mx-auto mb-1 flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold", i < step || status === "approved" ? "bg-green text-white" : i === step ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>{i < step || status === "approved" ? <Check className="h-4 w-4" /> : i + 1}</span>{s}</li>)}
      </ol>
      <ul className="space-y-2.5" data-testid="paper-trail">
        {events.map((e, i) => { const m = EVENT[e.action] ?? EVENT.created; return (
          <li key={i} className="flex gap-2 text-sm"><span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", m.tone)}><m.icon className="h-3.5 w-3.5" /></span>
            <div className="min-w-0"><b>{e.by}</b> {m.label}{e.version && e.version > 1 ? ` (version ${e.version})` : ""}<div className="text-[11px] text-muted-foreground">{fmtDateTime(e.created_at)}</div>{e.remarks ? <p className="mt-1 whitespace-pre-wrap rounded-lg bg-muted/60 px-2 py-1 text-xs">{e.remarks}</p> : null}</div></li>
        ); })}
      </ul>
    </div>
  );
}
