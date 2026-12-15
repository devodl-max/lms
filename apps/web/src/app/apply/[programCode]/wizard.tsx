"use client";
import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, CheckCircle2, AlertTriangle, GraduationCap, Copy, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Steps } from "@/components/ui/blocks";
import { cn, fmtDate } from "@/lib/utils";
import { docTypesFor } from "@/lib/apply-catalog";
import * as actions from "./actions";
import { NavRow, StepTitle } from "./ui";
import { StepKyc } from "./step-kyc";
import { StepPersonal } from "./step-personal";
import { StepAcademics } from "./step-academics";
import { StepAbc, StepConsent, StepDocuments, StepReview } from "./step-final";
import type { ActionResult, BatchInfo, DraftState, ProgramInfo } from "./types";

const STEPS = ["Program", "Aadhaar (DigiLocker)", "Personal", "Academics", "ABC / APAAR ID", "Documents", "Consent", "Review"];
type Props = {
  program: ProgramInfo;
  batches: BatchInfo[];
  initialDraft: DraftState | null;
  otherDraft: { tracking_id: string; code: string; name: string } | null;
  kycMode: "mock" | "digilocker";
  kycError: string | null;
  consent: { version: string; html: string };
};

/** First step that still needs work: steps are gated, so a returning applicant lands where they left off. */
function stepFromDraft(d: DraftState | null) {
  if (!d) return 0;
  if (!d.aadhaar_verified) return 1;
  return Math.min(Math.max(d.current_step - 1, 1), STEPS.length - 1);
}

export function ApplyWizard({ program, batches, initialDraft, otherDraft, kycMode, kycError, consent }: Props) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<DraftState | null>(initialDraft);
  const [step, setStep] = React.useState(stepFromDraft(initialDraft));
  const [pending, start] = React.useTransition();
  const [error, setError] = React.useState<string | null>(kycError ? `DigiLocker: ${kycError}` : null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const firstRender = React.useRef(true);
  // On each step change bring the step into view (phones stay scrolled at the bottom otherwise).
  React.useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    setError(null);
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    panelRef.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [step]);

  /** Run a server action, apply the returned draft; errors show inline (persistent) and as a toast. */
  const run = React.useCallback(<T,>(fn: () => Promise<ActionResult<T>>, onOk?: (r: Extract<ActionResult<T>, { ok: true }>) => void) => {
    start(async () => {
      const r = await fn();
      if (!r.ok) { setError(r.error); toast.error(r.error); return; }
      setError(null);
      setDraft(r.draft);
      onOk?.(r);
    });
  }, []);

  const docTypes = React.useMemo(
    () => docTypesFor({ programLevel: program.level, category: draft?.applicant.category, pwd: !!draft?.applicant.pwd, academics: draft?.academic_history.map((h) => ({ level: h.level, status: h.status })), tests: draft?.entrance_tests, hasWorkExperience: (draft?.work_experience.length ?? 0) > 0 }),
    [program.level, draft],
  );
  const tid = draft?.tracking_id;
  const copyTid = () => { if (tid) { navigator.clipboard?.writeText(tid); toast.success("Tracking ID copied"); } };
  const go = (s: number) => () => setStep(s);

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      {/* Programme summary rail */}
      <aside className="space-y-4">
        <div className={cn("overflow-hidden rounded-2xl border bg-card shadow-sm", step > 0 && "hidden lg:block")}>
          <div className="relative h-32 ssu-gradient">
            <Image src={program.image_url ?? "/brand/ssu-iconic-building-wide.webp"} alt="" fill sizes="280px" className="object-cover opacity-60 decorative" />
            <div className="absolute bottom-3 left-4 font-display text-2xl font-semibold text-white drop-shadow">Online {program.code}</div>
          </div>
          <div className="space-y-2 p-4 text-sm">
            <div className="font-semibold">{program.name}</div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-sand px-2 py-0.5 font-semibold text-maroon">{program.level}</span>
              <span className="rounded-full bg-sand px-2 py-0.5 font-semibold text-maroon">{program.duration_semesters} semesters</span>
              {program.feeSummary ? <span className="rounded-full bg-gold/20 px-2 py-0.5 font-semibold text-ink">{program.feeSummary}</span> : null}
            </div>
            <p className="text-xs text-muted-foreground"><GraduationCap className="mr-1 inline h-3.5 w-3.5" />Eligibility: {program.eligibility}</p>
          </div>
        </div>
        {step === 0 && !draft ? (
          <div className="rounded-2xl border p-4 text-xs text-muted-foreground">
            <div className="mb-1 font-semibold text-foreground">Keep these ready</div>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>Mobile number linked to your Aadhaar (for DigiLocker)</li>
              <li>ABC / APAAR ID — or create one on DigiLocker</li>
              <li>Marksheets: Class 10, 12{program.level === "PG" ? ", graduation" : ""}</li>
              <li>Entrance test scorecard, if any</li>
              <li>Photo and signature (JPG/PNG)</li>
            </ul>
          </div>
        ) : null}
        {tid ? (
          <div className={cn("rounded-2xl border border-gold/50 bg-gold/10 text-sm", step > 0 ? "p-3 lg:p-4" : "p-4")}>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your tracking ID</div>
            <div className="mt-1 flex items-center gap-2">
              <code className="rounded bg-card px-2 py-1 font-mono text-base font-bold text-maroon">{tid}</code>
              <Button type="button" variant="ghost" size="icon-sm" onClick={copyTid} aria-label="Copy tracking ID"><Copy /></Button>
            </div>
            <p className={cn("mt-2 text-xs text-muted-foreground", step > 0 && "hidden lg:block")}>Every step saves automatically in this browser. On another device, use <Link href="/apply/resume" className="font-semibold text-primary underline">Resume application</Link> with this ID and your email.</p>
          </div>
        ) : null}
      </aside>

      {/* Wizard */}
      <div className="min-w-0">
        <div className="mb-5 overflow-x-auto rounded-2xl border bg-card p-3"><Steps steps={STEPS} current={step} /></div>
        {otherDraft && !draft ? (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gold/60 bg-gold/10 p-4 text-sm">
            <Info className="h-5 w-5 shrink-0 text-ink" />
            <div className="min-w-0 flex-1">You have an unfinished application for <strong>{otherDraft.name}</strong> ({otherDraft.tracking_id}). Starting this one keeps that draft — reopen it any time with Resume application.</div>
            <Button asChild size="sm" variant="outline"><Link href={`/apply/${otherDraft.code}`}>Continue {otherDraft.code} application</Link></Button>
          </div>
        ) : null}
        <div ref={panelRef} className="scroll-mt-20 rounded-2xl border bg-card p-5 shadow-sm md:p-6">
          {error ? (
            <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}{/Resume application/.test(error) ? <> <Link href="/apply/resume" className="font-semibold underline">Open Resume application</Link></> : null}</span>
            </div>
          ) : null}
          {step === 0 ? <StepProgram program={program} batches={batches} draft={draft} pending={pending} onContinue={(batchId) => run(() => actions.startDraft(program.code, batchId), (r) => setStep(r.draft.aadhaar_verified ? 2 : 1))} /> : null}
          {step === 1 && draft ? <StepKyc draft={draft} mode={kycMode} pending={pending} run={run} onNext={go(2)} onBack={go(0)} /> : null}
          {step === 2 && draft ? <StepPersonal draft={draft} pending={pending} run={run} onNext={go(3)} onBack={go(1)} /> : null}
          {step === 3 && draft ? <StepAcademics draft={draft} program={program} pending={pending} run={run} onNext={go(4)} onBack={go(2)} /> : null}
          {step === 4 && draft ? <StepAbc draft={draft} mode={kycMode} pending={pending} run={run} onNext={go(5)} onBack={go(3)} /> : null}
          {step === 5 && draft ? <StepDocuments draft={draft} docTypes={docTypes} pending={pending} run={run} setDraft={setDraft} onNext={go(6)} onBack={go(4)} /> : null}
          {step === 6 && draft ? <StepConsent draft={draft} consent={consent} pending={pending} run={run} onNext={go(7)} onBack={go(5)} /> : null}
          {step === 7 && draft ? <StepReview draft={draft} program={program} batches={batches} docTypes={docTypes} pending={pending} run={run} goto={setStep} onSubmitted={(t) => router.push(`/apply/status/${t}?submitted=1`)} /> : null}
          {step > 0 && !draft ? <p className="text-sm text-muted-foreground">Start by choosing a batch.</p> : null}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 1 program & batch */
function StepProgram({ program, batches, draft, pending, onContinue }: { program: ProgramInfo; batches: BatchInfo[]; draft: DraftState | null; pending: boolean; onContinue: (batchId: string) => void }) {
  const [batchId, setBatchId] = React.useState(draft?.batch_id ?? batches[0]?.id ?? "");
  return (
    <div>
      <StepTitle icon={CalendarDays} title="Choose your batch" hint={`Admissions open for Online ${program.code}. Pick the intake you want to join.`} />
      {batches.length === 0 ? (
        <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No batch is open for admission right now. <Link href="/apply" className="text-primary underline">See other programmes</Link>.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {batches.map((b) => (
            <button key={b.id} type="button" onClick={() => setBatchId(b.id)} className={cn("flex items-center gap-3 rounded-2xl border p-4 text-left transition", batchId === b.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-muted/40")} aria-pressed={batchId === b.id}>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-maroon"><CalendarDays className="h-6 w-6" /></div>
              <div><div className="font-semibold">{b.intake_label} intake</div><div className="text-xs text-muted-foreground">Classes start {fmtDate(b.start_date)} · {b.status}</div></div>
              {batchId === b.id ? <CheckCircle2 className="ml-auto h-5 w-5 text-primary" /> : null}
            </button>
          ))}
        </div>
      )}
      <NavRow next={batchId ? () => onContinue(batchId) : undefined} nextLabel={draft ? "Continue" : "Start application"} pending={pending} disabled={!batchId} />
    </div>
  );
}
