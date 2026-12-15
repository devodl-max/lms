import Link from "next/link";
import { notFound } from "next/navigation";
import { Layers, Settings2, ListOrdered, Wallet, ShieldCheck, Award, Scale, Rocket, FileSignature, TreePine, Users, Building2, CheckCircle2 } from "lucide-react";
import { PageHeader, Section, Table, THead, TBody, TR, TH, TD, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { adminCtx, parseFeeStructure, sp, type SP } from "../../_components/p1-lib";
import { ProgramDetailsForm } from "../program-details-form";
import { saveSemesters, saveEligibility, saveWeightage, saveRules, saveCertificateTemplate } from "../actions";
import { FeeEditor } from "./fee-editor";
import { GradingEditor } from "./grading-editor";
import { CurriculumTree, type TreeSemester } from "./curriculum-tree";
import { FacultyMatrix } from "./faculty-matrix";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "details", label: "Details", icon: Settings2 },
  { key: "semesters", label: "Semesters", icon: ListOrdered },
  { key: "fees", label: "Fee structure", icon: Wallet },
  { key: "eligibility", label: "Eligibility", icon: ShieldCheck },
  { key: "grading", label: "Grading", icon: Award },
  { key: "weightage", label: "Weightage", icon: Scale },
  { key: "rules", label: "Promotion & degree", icon: Rocket },
  { key: "certificate", label: "Certificate", icon: FileSignature },
  { key: "curriculum", label: "Curriculum", icon: TreePine },
  { key: "faculty", label: "Faculty", icon: Users },
] as const;

export default async function ProgramPage({ params, searchParams }: PageProps<"/admin/programs/[programId]">) {
  const { programId } = await params;
  const q = (await searchParams) as SP;
  const tab = sp(q, "tab", "details");
  const saved = sp(q, "saved") === "1";
  const error = sp(q, "error");
  const { db } = await adminCtx();
  const { data: program } = await db.from("programs").select("*").eq("id", programId).maybeSingle();
  if (!program) notFound();

  const [{ data: semesters }, { data: subjects }, { data: batches }, { data: allPrograms }, { data: faculty }, { data: sf }, { count: students }] = await Promise.all([
    db.from("semesters").select("*").eq("program_id", programId).order("number"),
    db.from("subjects").select("*").eq("program_id", programId).order("code"),
    db.from("batches").select("id, intake_label, status, start_date").eq("program_id", programId).order("start_date", { ascending: false }),
    db.from("programs").select("id, code, name").neq("id", programId).order("code"),
    db.from("profiles").select("id, full_name").contains("roles", ["faculty"]).eq("is_active", true).order("full_name"),
    db.from("subject_faculty").select("subject_id, batch_id, faculty_id"),
    db.from("enrolments").select("id", { count: "exact", head: true }).eq("program_id", programId),
  ]);
  const subjectIds = (subjects ?? []).map((s) => s.id);
  const { data: modules } = subjectIds.length ? await db.from("modules").select("*").in("subject_id", subjectIds).order("order") : { data: [] };
  const moduleIds = (modules ?? []).map((m) => m.id);
  const { data: chapters } = moduleIds.length ? await db.from("chapters").select("*").in("module_id", moduleIds).order("order") : { data: [] };

  const tree: TreeSemester[] = (semesters ?? []).map((sem) => ({
    id: sem.id, number: sem.number, credits_required: sem.credits_required,
    subjects: (subjects ?? []).filter((s) => s.semester_id === sem.id).map((s) => ({
      id: s.id, code: s.code, name: s.name, credits: s.credits, type: s.type, description: s.description,
      modules: (modules ?? []).filter((m) => m.subject_id === s.id).map((m) => ({
        id: m.id, order: m.order, title: m.title, description: m.description,
        chapters: (chapters ?? []).filter((c) => c.module_id === m.id).map((c) => ({ id: c.id, order: c.order, title: c.title, prerequisite_chapter_id: c.prerequisite_chapter_id, estimated_hours: Number(c.estimated_hours ?? 0), unlock_type: ((c.unlock_rule as { type?: string } | null)?.type ?? "prev_quiz_passed") })),
      })),
    })),
  }));

  const fs = parseFeeStructure(program.fee_structure);
  const elig = (program.eligibility_criteria ?? {}) as { required_level?: string; min_percent?: number; allowed_boards?: string[]; min_age?: number; notes?: string };
  const w = (program.internal_weightage ?? {}) as Record<string, number>;
  const pr = (program.promotion_rules ?? {}) as { min_credit_percent?: number; max_backlogs?: number; no_fee_dues?: boolean };
  const dr = (program.degree_rules ?? {}) as { all_semesters_passed?: boolean; project_required?: boolean; no_dues?: boolean; min_duration_semesters?: number };
  const ct = (program.certificate_template ?? {}) as { registrar_name?: string; vice_chancellor?: string; signatory_titles?: string[]; seal_text?: string; degree_title?: string; footer_note?: string };
  const grading = Array.isArray(program.grading_scheme) ? (program.grading_scheme as { min: number; grade: string; points: number }[]) : [];

  return (
    <div>
      <PageHeader title={`${program.code} · ${program.name}`} subtitle={`${program.level} · ${program.duration_semesters} semesters · ${program.total_credits} credits · ${students ?? 0} students · ${(batches ?? []).length} batches`} icon={Layers} crumbs={[{ label: "Programs", href: "/admin/programs" }, { label: program.code }]}
        actions={<Button asChild variant="gold" size="sm"><Link href={`/admin/batches?program=${program.id}`}><Building2 /> Batches</Link></Button>} />

      <nav className="mb-4 flex flex-wrap gap-1 rounded-xl bg-muted p-1" aria-label="Program sections">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/programs/${program.id}?tab=${t.key}`} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-all", tab === t.key ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            <t.icon className="h-4 w-4" /> {t.label}
          </Link>
        ))}
      </nav>
      {saved ? <p className="mb-3 flex items-center gap-2 rounded-lg bg-green/10 p-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Saved.</p> : null}
      {error ? <p className="mb-3 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{error}</p> : null}

      {tab === "details" ? (
        <Card><CardHeader><CardTitle>Details</CardTitle><CardDescription>Changing the duration adds missing semesters (never removes).</CardDescription></CardHeader><CardContent><ProgramDetailsForm program={program} /></CardContent></Card>
      ) : null}

      {tab === "semesters" ? (
        <Card>
          <CardHeader><CardTitle>Semesters</CardTitle><CardDescription>Credits required per semester; total credits are recomputed on save.</CardDescription></CardHeader>
          <CardContent>
            <form action={saveSemesters}>
              <input type="hidden" name="id" value={program.id} />
              <Table>
                <THead><TR><TH>Semester</TH><TH>Credits required</TH><TH>Subjects</TH></TR></THead>
                <TBody>
                  {(semesters ?? []).map((s) => (
                    <TR key={s.id}>
                      <TD><input type="hidden" name="number" value={s.number} /><b>Semester {s.number}</b></TD>
                      <TD><Input name="credits_required" type="number" min={0} defaultValue={s.credits_required} className="h-9 w-28" aria-label={`Credits for semester ${s.number}`} /></TD>
                      <TD className="text-xs text-muted-foreground">{(subjects ?? []).filter((x) => x.semester_id === s.id).length} subject(s) · {(subjects ?? []).filter((x) => x.semester_id === s.id).reduce((a, x) => a + x.credits, 0)} credits defined</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <Button type="submit" variant="gold" className="mt-3">Save semesters</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {tab === "fees" ? <FeeEditor programId={program.id} initial={fs} semesterCount={(semesters ?? []).length} /> : null}

      {tab === "eligibility" ? (
        <Card>
          <CardHeader><CardTitle>Eligibility criteria</CardTitle><CardDescription>Used by the public application form for the soft eligibility check.</CardDescription></CardHeader>
          <CardContent>
            <form action={saveEligibility} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="id" value={program.id} />
              <Field label="Required qualification level"><Select name="required_level" defaultValue={elig.required_level ?? "graduation"}>{["10th", "12th", "graduation", "post_graduation"].map((l) => <option key={l} value={l}>{l}</option>)}</Select></Field>
              <Field label="Minimum percentage"><Input name="min_percent" type="number" min={0} max={100} step="0.5" defaultValue={elig.min_percent ?? 50} /></Field>
              <Field label="Allowed boards / universities" hint="Comma separated; blank = any recognised" className="sm:col-span-2"><Input name="allowed_boards" defaultValue={(elig.allowed_boards ?? []).join(", ")} placeholder="CBSE, ICSE, Any UGC-recognised university" /></Field>
              <Field label="Minimum age (optional)"><Input name="min_age" type="number" min={0} defaultValue={elig.min_age ?? ""} /></Field>
              <Field label="Notes shown to applicants" className="sm:col-span-2"><Textarea name="notes" defaultValue={elig.notes ?? ""} /></Field>
              <div className="sm:col-span-2"><Button type="submit" variant="gold">Save eligibility</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {tab === "grading" ? <GradingEditor programId={program.id} initial={grading} passPercent={Number(program.pass_percent ?? 40)} /> : null}

      {tab === "weightage" ? (
        <Card>
          <CardHeader><CardTitle>Internal weightage</CardTitle><CardDescription>Internal components must total 100; internal + external share must total 100.</CardDescription></CardHeader>
          <CardContent>
            <form action={saveWeightage} className="grid gap-4 sm:grid-cols-3">
              <input type="hidden" name="id" value={program.id} />
              {(["quiz", "assignment", "forum", "attendance"] as const).map((k) => <Field key={k} label={`${k} %`}><Input name={k} type="number" min={0} max={100} defaultValue={w[k] ?? 0} /></Field>)}
              <Field label="Internal share %"><Input name="internal_share" type="number" min={0} max={100} defaultValue={w.internal_share ?? 30} /></Field>
              <Field label="External (exam) share %"><Input name="external_share" type="number" min={0} max={100} defaultValue={w.external_share ?? 70} /></Field>
              <div className="sm:col-span-3"><Button type="submit" variant="gold">Save weightage</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {tab === "rules" ? (
        <form action={saveRules} className="grid gap-4 lg:grid-cols-2">
          <input type="hidden" name="id" value={program.id} />
          <Card>
            <CardHeader><CardTitle>Promotion rules</CardTitle><CardDescription>Applied by run_promotion at semester end.</CardDescription></CardHeader>
            <CardContent className="grid gap-4">
              <Field label="Minimum credit % earned"><Input name="min_credit_percent" type="number" min={0} max={100} defaultValue={pr.min_credit_percent ?? 50} /></Field>
              <Field label="Maximum backlogs carried"><Input name="max_backlogs" type="number" min={0} defaultValue={pr.max_backlogs ?? 2} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="no_fee_dues" defaultChecked={pr.no_fee_dues ?? true} className="h-4 w-4" /> Require no fee dues</label>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Degree rules</CardTitle><CardDescription>Checked by check_degree_eligibility.</CardDescription></CardHeader>
            <CardContent className="grid gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="all_semesters_passed" defaultChecked={dr.all_semesters_passed ?? true} className="h-4 w-4" /> All semesters passed</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="project_required" defaultChecked={dr.project_required ?? true} className="h-4 w-4" /> Project subject required</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="no_dues" defaultChecked={dr.no_dues ?? true} className="h-4 w-4" /> No dues (fees, library)</label>
              <Field label="Minimum duration (semesters)"><Input name="min_duration_semesters" type="number" min={1} defaultValue={dr.min_duration_semesters ?? program.duration_semesters} /></Field>
            </CardContent>
          </Card>
          <div className="lg:col-span-2"><Button type="submit" variant="gold">Save rules</Button></div>
        </form>
      ) : null}

      {tab === "certificate" ? (
        <Card>
          <CardHeader><CardTitle>Certificate template</CardTitle><CardDescription>Names and titles printed on marksheets, provisional and degree certificates.</CardDescription></CardHeader>
          <CardContent>
            <form action={saveCertificateTemplate} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="id" value={program.id} />
              <Field label="Degree title" className="sm:col-span-2"><Input name="degree_title" defaultValue={ct.degree_title ?? program.name} /></Field>
              <Field label="Registrar name"><Input name="registrar_name" defaultValue={ct.registrar_name ?? ""} placeholder="Prof. (Dr.) ..." /></Field>
              <Field label="Vice-Chancellor name"><Input name="vice_chancellor" defaultValue={ct.vice_chancellor ?? ""} /></Field>
              <Field label="Signatory titles" hint="Comma separated, left to right" className="sm:col-span-2"><Input name="signatory_titles" defaultValue={(ct.signatory_titles ?? ["Registrar", "Controller of Examinations", "Vice-Chancellor"]).join(", ")} /></Field>
              <Field label="Seal text"><Input name="seal_text" defaultValue={ct.seal_text ?? "Sri Sri University · Cuttack, Odisha"} /></Field>
              <Field label="Footer note"><Input name="footer_note" defaultValue={ct.footer_note ?? "Verify at /verify/<token>"} /></Field>
              <div className="sm:col-span-2"><Button type="submit" variant="gold">Save template</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {tab === "curriculum" ? (
        (semesters ?? []).length === 0 ? <EmptyState icon={TreePine} title="No semesters yet" description="Save the program duration first." /> : <CurriculumTree programId={program.id} tree={tree} otherPrograms={allPrograms ?? []} />
      ) : null}

      {tab === "faculty" ? (
        (batches ?? []).length === 0 || (subjects ?? []).length === 0 ? (
          <EmptyState icon={Users} title="Nothing to assign yet" description="Add subjects in the curriculum and create at least one batch, then assign faculty per subject per batch." action={<Button asChild variant="outline"><Link href={`/admin/batches?program=${program.id}`}>Go to batches</Link></Button>} />
        ) : (
          <Section title="Faculty per subject per batch" description="Pick who teaches each subject in each intake. These assignments drive the timetable and faculty workspace.">
            <FacultyMatrix programId={program.id} subjects={(subjects ?? []).map((s) => ({ id: s.id, code: s.code, name: s.name, semester: (semesters ?? []).find((x) => x.id === s.semester_id)?.number ?? 0 }))} batches={(batches ?? []).map((b) => ({ id: b.id, label: b.intake_label, status: b.status }))} faculty={(faculty ?? []).map((f) => ({ id: f.id, name: f.full_name }))} assignments={(sf ?? []).filter((x) => x.batch_id).map((x) => ({ subject_id: x.subject_id, batch_id: x.batch_id as string, faculty_id: x.faculty_id }))} />
          </Section>
        )
      ) : null}
    </div>
  );
}
