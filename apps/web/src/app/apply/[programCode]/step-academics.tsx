"use client";
import * as React from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, GraduationCap, Plus, Trash2, Trophy, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BOARDS_12, LEVEL_LABEL, PG_DEGREES, UG_DEGREES, academicLevelsFor, cgpaToPercent, testsFor, type AcademicLevel } from "@/lib/apply-catalog";
import type { AcademicRow, EntranceTestRow, WorkRow } from "@/lib/apply";
import * as actions from "./actions";
import { CheckRow, NavRow, SectionTitle, StepTitle, type RunFn } from "./ui";
import type { DraftState, ProgramInfo } from "./types";

type Row = Required<Pick<AcademicRow, "level" | "board" | "year" | "percentage">> & { status: "passed" | "appearing"; institution: string; stream: string; score_type: "percentage" | "cgpa"; cgpa: string; cgpa_scale: string; mode: string; roll_no: string };
const blankRow = (level: AcademicLevel, h?: AcademicRow): Row => ({
  level, board: h?.board ?? "", year: h?.year ?? "", percentage: h?.score_type === "cgpa" ? "" : h?.percentage ?? "", status: h?.status ?? "passed",
  institution: h?.institution ?? "", stream: h?.stream ?? "", score_type: h?.score_type ?? "percentage", cgpa: h?.cgpa ?? "", cgpa_scale: h?.cgpa_scale ?? "10", mode: h?.mode ?? "regular", roll_no: h?.roll_no ?? "",
});

/** Step 4 — academic record, entrance tests cleared (programme-specific) and work experience. */
export function StepAcademics({ draft, program, pending, run, onNext, onBack }: { draft: DraftState; program: ProgramInfo; pending: boolean; run: RunFn; onNext: () => void; onBack: () => void }) {
  const levels = academicLevelsFor(program.level);
  const tests = testsFor(program.code, program.level);
  const pg = program.level === "PG";
  const [rows, setRows] = React.useState<Row[]>(levels.map((l) => blankRow(l.level, draft.academic_history.find((h) => h.level === l.level))));
  const [testRows, setTestRows] = React.useState<EntranceTestRow[]>(draft.entrance_tests.length ? draft.entrance_tests : []);
  const [noTest, setNoTest] = React.useState(!!draft.applicant.no_entrance_test);
  const [work, setWork] = React.useState<WorkRow[]>(draft.work_experience);
  const [subjects, setSubjects] = React.useState(!!draft.applicant.subjects_confirmed);
  const [warnings, setWarnings] = React.useState<string[] | null>(draft.eligibility_check && draft.academic_history.length ? draft.eligibility_check.warnings : null);
  const dirty = () => setWarnings(null);
  const upd = (i: number, k: keyof Row, v: string) => { dirty(); setRows((r) => r.map((row, j) => (j === i ? { ...row, [k]: v } : row))); };
  const updTest = (i: number, k: keyof EntranceTestRow, v: string) => { dirty(); setTestRows((r) => r.map((row, j) => (j === i ? { ...row, [k]: v } : row))); };
  const updWork = (i: number, k: keyof WorkRow, v: string | boolean) => { dirty(); setWork((r) => r.map((row, j) => (j === i ? { ...row, [k]: v } : row))); };
  const months = work.reduce((s, w) => {
    if (!w.from) return s;
    const end = w.current || !w.to ? new Date().toISOString().slice(0, 7) : w.to;
    const [y1, m1] = w.from.split("-").map(Number), [y2, m2] = end.split("-").map(Number);
    return s + Math.max(0, (y2 - y1) * 12 + (m2 - m1));
  }, 0);

  const save = () => run(() => actions.saveAcademics(draft.tracking_id, { rows, tests: noTest ? [] : testRows, no_entrance_test: noTest, work, subjects_confirmed: subjects }), (r) => { setWarnings(r.data?.warnings ?? []); toast.success("Academic details saved"); });

  return (
    <div>
      <StepTitle icon={GraduationCap} title="Academic background" hint={`Eligibility: ${program.eligibility}`} />

      <SectionTitle hint="Enter every qualification from Class 10 upwards. Final-year students can choose “Result awaited” for graduation.">Qualifications</SectionTitle>
      <div className="space-y-4">
        {levels.map((l, i) => {
          const r = rows[i];
          const higher = l.level === "graduation" || l.level === "post_graduation";
          return (
            <fieldset key={l.level} className="rounded-2xl border p-4" aria-label={LEVEL_LABEL[l.level]}>
              <legend className="px-1 font-semibold">{LEVEL_LABEL[l.level]}{l.required ? <span className="text-destructive"> *</span> : <span className="ml-1 text-xs font-normal text-muted-foreground">optional</span>}</legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {higher ? (
                  <Field label="Result status"><Select value={r.status} onChange={(e) => upd(i, "status", e.target.value)}><option value="passed">Passed</option><option value="appearing">Result awaited / final year</option></Select></Field>
                ) : null}
                <Field label={higher ? "University" : "Board"} className={higher ? "" : "lg:col-span-2"}>
                  {l.level === "12th" || l.level === "10th" ? (
                    <><Input list={`boards-${l.level}`} value={r.board} onChange={(e) => upd(i, "board", e.target.value)} /><datalist id={`boards-${l.level}`}>{BOARDS_12.filter((b) => (l.level === "10th" ? !/CHSE|Diploma/.test(b) : b !== "BSE Odisha")).map((b) => <option key={b} value={b} />)}</datalist></>
                  ) : <Input value={r.board} onChange={(e) => upd(i, "board", e.target.value)} placeholder="e.g. Utkal University" />}
                </Field>
                <Field label={higher ? "College / institution" : "School"} className={higher ? "" : "lg:col-span-2"}><Input value={r.institution} onChange={(e) => upd(i, "institution", e.target.value)} /></Field>
                {higher ? (
                  <Field label="Degree"><Input list={`deg-${l.level}`} value={r.stream} onChange={(e) => upd(i, "stream", e.target.value)} placeholder={l.level === "graduation" ? "e.g. B.Com." : "e.g. M.A."} /><datalist id={`deg-${l.level}`}>{(l.level === "graduation" ? UG_DEGREES : PG_DEGREES).map((d) => <option key={d} value={d} />)}</datalist></Field>
                ) : l.level === "12th" ? (
                  <Field label="Stream"><Select value={r.stream} onChange={(e) => upd(i, "stream", e.target.value)}><option value="">Choose…</option>{["Science", "Commerce", "Arts / Humanities", "Vocational", "Diploma (engineering)", "Other"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
                ) : null}
                <Field label={r.status === "appearing" ? "Expected year" : "Year of passing"}><Input inputMode="numeric" maxLength={4} value={r.year} onChange={(e) => upd(i, "year", e.target.value.replace(/\D/g, ""))} /></Field>
                <Field label="Marks as"><Select value={r.score_type} onChange={(e) => upd(i, "score_type", e.target.value)}><option value="percentage">Percentage</option><option value="cgpa">CGPA / CPI</option></Select></Field>
                {r.score_type === "percentage" ? (
                  <Field label={r.status === "appearing" ? "Percentage so far" : "Percentage"}><Input inputMode="decimal" value={r.percentage} onChange={(e) => upd(i, "percentage", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
                ) : (
                  <>
                    <Field label="CGPA" hint={r.cgpa ? `≈ ${cgpaToPercent(+r.cgpa, +r.cgpa_scale)}%${r.cgpa_scale === "10" ? " (×9.5)" : ""}` : undefined}><Input inputMode="decimal" value={r.cgpa} onChange={(e) => upd(i, "cgpa", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
                    <Field label="Out of"><Select value={r.cgpa_scale} onChange={(e) => upd(i, "cgpa_scale", e.target.value)}>{["10", "7", "5", "4"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
                  </>
                )}
                <Field label="Roll / registration no."><Input value={r.roll_no} onChange={(e) => upd(i, "roll_no", e.target.value)} /></Field>
                {higher ? <Field label="Mode of study"><Select value={r.mode} onChange={(e) => upd(i, "mode", e.target.value)}><option value="regular">Regular</option><option value="distance">Distance (ODL)</option><option value="online">Online</option></Select></Field> : null}
              </div>
            </fieldset>
          );
        })}
      </div>
      {program.requiredSubjects.length ? (
        <CheckRow className="mt-4" checked={subjects} onChange={(v) => { dirty(); setSubjects(v); }} label={`I studied ${program.requiredSubjects.join(", ")} at 10+2 or graduation`} />
      ) : null}

      <SectionTitle hint={pg ? `Not mandatory for Online ${program.code}, but a valid score strengthens your application.` : "Optional — add any you have taken."}>
        <Trophy className="mr-1 inline h-4 w-4" />National / state entrance tests
      </SectionTitle>
      <CheckRow checked={noTest} onChange={(v) => { dirty(); setNoTest(v); }} label="I have not taken any national / state entrance test" />
      {!noTest ? (
        <div className="mt-3 space-y-3">
          {testRows.map((t, i) => {
            const meta = tests.find((x) => x.code === t.test);
            return (
              <div key={i} className="grid gap-3 rounded-2xl border p-4 sm:grid-cols-2 lg:grid-cols-[1.6fr_0.7fr_1fr_1fr_1fr_auto]">
                <Field label="Test"><Select value={t.test} onChange={(e) => updTest(i, "test", e.target.value)} aria-label={`Entrance test ${i + 1}`}><option value="">Choose…</option>{tests.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</Select></Field>
                {t.test === "OTHER" ? <Field label="Test name"><Input value={t.test_other ?? ""} onChange={(e) => updTest(i, "test_other", e.target.value)} /></Field> : null}
                <Field label="Year"><Input inputMode="numeric" maxLength={4} value={t.year} onChange={(e) => updTest(i, "year", e.target.value.replace(/\D/g, ""))} /></Field>
                <Field label="Roll / registration no."><Input value={t.roll_no ?? ""} onChange={(e) => updTest(i, "roll_no", e.target.value)} /></Field>
                <Field label={meta?.scoreLabel === "Percentile" ? "Score" : meta?.scoreLabel ?? "Score"}><Input value={t.score ?? ""} onChange={(e) => updTest(i, "score", e.target.value)} /></Field>
                <Field label="Percentile"><Input inputMode="decimal" value={t.percentile ?? ""} onChange={(e) => updTest(i, "percentile", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
                <div className="flex items-end"><Button type="button" variant="ghost" size="icon" aria-label={`Remove test ${i + 1}`} onClick={() => { dirty(); setTestRows((r) => r.filter((_, j) => j !== i)); }}><Trash2 className="text-destructive" /></Button></div>
              </div>
            );
          })}
          {testRows.length < 6 ? <Button type="button" variant="outline" size="sm" onClick={() => { dirty(); setTestRows((r) => [...r, { test: "", year: String(new Date().getFullYear()), roll_no: "", score: "", percentile: "" }]); }}><Plus /> Add a test</Button> : null}
          <p className="text-xs text-muted-foreground">You will upload the scorecard for each test in the Documents step.</p>
        </div>
      ) : null}

      {pg ? (
        <>
          <SectionTitle hint={program.code.startsWith("MBA") ? "Work experience is valued for the MBA — add every role, including internships over 3 months." : "Optional."}><Briefcase className="mr-1 inline h-4 w-4" />Work experience {months ? <span className="ml-1 normal-case text-muted-foreground">· {Math.floor(months / 12)} yr {months % 12} mo total</span> : null}</SectionTitle>
          <div className="space-y-3">
            {work.map((w, i) => (
              <div key={i} className="grid gap-3 rounded-2xl border p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.2fr_1fr_0.9fr_0.9fr_auto]">
                <Field label="Organisation"><Input value={w.organisation} onChange={(e) => updWork(i, "organisation", e.target.value)} /></Field>
                <Field label="Designation"><Input value={w.designation} onChange={(e) => updWork(i, "designation", e.target.value)} /></Field>
                <Field label="Sector"><Select value={w.sector ?? ""} onChange={(e) => updWork(i, "sector", e.target.value)}><option value="">—</option>{["IT / software", "Banking & finance", "Manufacturing", "Government / PSU", "Education", "Healthcare", "Retail / FMCG", "Consulting", "Start-up / own business", "Other"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
                <Field label="From"><Input type="month" value={w.from} onChange={(e) => updWork(i, "from", e.target.value)} /></Field>
                <Field label="To"><Input type="month" value={w.to ?? ""} disabled={w.current} onChange={(e) => updWork(i, "to", e.target.value)} /></Field>
                <div className="flex items-end"><Button type="button" variant="ghost" size="icon" aria-label={`Remove job ${i + 1}`} onClick={() => { dirty(); setWork((r) => r.filter((_, j) => j !== i)); }}><Trash2 className="text-destructive" /></Button></div>
                <CheckRow className="sm:col-span-2 lg:col-span-6" checked={!!w.current} onChange={(v) => updWork(i, "current", v)} label="I currently work here" />
              </div>
            ))}
            {work.length < 8 ? <Button type="button" variant="outline" size="sm" onClick={() => { dirty(); setWork((r) => [...r, { organisation: "", designation: "", sector: "", from: "", to: "", current: false }]); }}><Plus /> Add work experience</Button> : null}
          </div>
        </>
      ) : null}

      {warnings ? (
        warnings.length ? (
          <div className="mt-5 rounded-xl border border-gold/60 bg-gold/10 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-ink" /> Eligibility check (soft warning)</div>
            <ul className="mt-2 list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            <p className="mt-2 text-xs text-muted-foreground">You can still submit. The admissions team will review your eligibility and may ask for more documents.</p>
          </div>
        ) : (
          <div className="mt-5 flex items-center gap-2 rounded-xl bg-green/10 p-3 text-sm font-semibold text-green"><CheckCircle2 className="h-4 w-4" /> You meet the eligibility criteria.</div>
        )
      ) : null}
      <div className={cn("mt-5 flex justify-end")}><Button type="button" loading={pending} onClick={save}>Save &amp; check eligibility</Button></div>
      <NavRow onBack={onBack} next={warnings ? onNext : undefined} pending={pending} disabled={!warnings} />
    </div>
  );
}
