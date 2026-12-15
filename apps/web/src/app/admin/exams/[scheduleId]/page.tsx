import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Plus, Pencil, Trash2, Ticket, UserCheck, Gavel, ShieldAlert, Eye } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea, Label } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent, Switch, Progress } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/utils";
import type { Tables } from "@/lib/db/types";
import { adminCtx } from "../../_components/p2-lib";
import { ActionButton, ActionDialog } from "../../_components/p2-client";
import { upsertExam, deleteExam, regenerateHallTickets, assignEvaluators, moderateEvaluation } from "../actions";

type Subject = { id: string; code: string; name: string };
type Paper = { id: string; subject_id: string; title: string; set_no: number; total_marks: number | null };
type PConf = { ai_monitoring?: boolean; eye_tracking?: boolean; face_match?: boolean; audio?: boolean; tab_switch_limit?: number };

function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ExamFields({ subjects, papers, exam }: { subjects: Subject[]; papers: Paper[]; exam?: Tables<"exams"> }) {
  const pc = (exam?.proctoring_config ?? {}) as PConf;
  const sets = (exam?.paper_ids ?? []) as string[];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Subject" required>
          <Select name="subject_id" defaultValue={exam?.subject_id ?? ""} required>
            <option value="" disabled>Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
        </Field>
        <Field label="Starts at" required><Input type="datetime-local" name="starts_at" defaultValue={toLocalInput(exam?.starts_at)} required /></Field>
        <Field label="Duration (minutes)" required><Input type="number" name="duration_minutes" min={10} max={600} defaultValue={exam?.duration_minutes ?? 120} required /></Field>
        <Field label="Grace / resume window (minutes)"><Input type="number" name="grace_minutes" min={0} max={120} defaultValue={exam?.grace_minutes ?? 10} /></Field>
        <Field label="Max marks" required><Input type="number" name="max_marks" min={1} step="0.5" defaultValue={Number(exam?.max_marks ?? 70)} required /></Field>
        <Field label="Pass marks" required><Input type="number" name="pass_marks" min={0} step="0.5" defaultValue={Number(exam?.pass_marks ?? 28)} required /></Field>
      </div>
      <div>
        <Label>Paper sets (locked papers of the subject)</Label>
        <p className="mb-2 text-xs text-muted-foreground">Students get a random set at attempt start. Lock papers from Faculty → Papers first.</p>
        <div className="grid max-h-40 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
          {papers.length === 0 ? <span className="text-xs text-muted-foreground">No locked papers yet for any subject in this semester.</span> : null}
          {papers.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="paper_ids" value={p.id} defaultChecked={sets.includes(p.id)} className="h-4 w-4 accent-[var(--ssu-maroon)]" />
              <span className="truncate">{p.title} · Set {p.set_no}{p.total_marks ? ` · ${p.total_marks}m` : ""}</span>
              <span className="ml-auto text-[10px] text-muted-foreground">{subjects.find((s) => s.id === p.subject_id)?.code}</span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <Label>Proctoring configuration</Label>
        <div className="mt-2 grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
          {([["ai_monitoring", "AI monitoring", pc.ai_monitoring ?? true], ["eye_tracking", "Eye / gaze tracking", pc.eye_tracking ?? true], ["face_match", "Biometric face match", pc.face_match ?? true], ["audio", "Audio monitoring", pc.audio ?? true]] as [string, string, boolean][]).map(([k, label, def]) => (
            <div key={k} className="flex items-center justify-between gap-2 text-sm">
              <span>{label}</span>
              <Switch name={k} defaultChecked={def} aria-label={label} />
            </div>
          ))}
          <Field label="Tab-switch limit" className="sm:col-span-2"><Input type="number" name="tab_switch_limit" min={0} max={50} defaultValue={pc.tab_switch_limit ?? 3} /></Field>
        </div>
      </div>
    </div>
  );
}

export default async function SchedulePage({ params }: PageProps<"/admin/exams/[scheduleId]">) {
  const { scheduleId } = await params;
  const { admin } = await adminCtx();
  const { data: schedule } = await admin.from("exam_schedules").select("*, batch_semesters(id, batch_id, semester_id, batches(intake_label, program_id, programs(code, name)), semesters(number))").eq("id", scheduleId).maybeSingle();
  if (!schedule) notFound();
  const bs = schedule.batch_semesters as unknown as { id: string; batch_id: string; semester_id: string; batches: { intake_label: string; program_id: string; programs: { code: string; name: string } }; semesters: { number: number } };
  const [{ data: subjects }, { data: exams }] = await Promise.all([
    admin.from("subjects").select("id, code, name").eq("program_id", bs.batches.program_id).eq("semester_id", bs.semester_id).order("code"),
    admin.from("exams").select("*").eq("exam_schedule_id", scheduleId).order("starts_at"),
  ]);
  const subjIds = (subjects ?? []).map((s) => s.id);
  const examIds = (exams ?? []).map((e) => e.id);
  const [{ data: papers }, { data: regs }, { data: attempts }] = await Promise.all([
    subjIds.length ? admin.from("papers").select("id, subject_id, title, set_no, total_marks").in("subject_id", subjIds).eq("locked", true).order("set_no") : Promise.resolve({ data: [] as Paper[] }),
    examIds.length ? admin.from("exam_registrations").select("*").in("exam_id", examIds).order("created_at") : Promise.resolve({ data: [] as Tables<"exam_registrations">[] }),
    examIds.length ? admin.from("exam_attempts").select("id, exam_id, student_id, status, flags, submitted_at, proctoring_session_id, ip").in("exam_id", examIds) : Promise.resolve({ data: [] as Pick<Tables<"exam_attempts">, "id" | "exam_id" | "student_id" | "status" | "flags" | "submitted_at" | "proctoring_session_id" | "ip">[] }),
  ]);
  const attemptIds = (attempts ?? []).map((a) => a.id);
  const [{ data: evaluations }, { data: evaluators }, { data: psessions }] = await Promise.all([
    attemptIds.length ? admin.from("evaluations").select("*").in("exam_attempt_id", attemptIds) : Promise.resolve({ data: [] as Tables<"evaluations">[] }),
    admin.from("profiles").select("id, full_name, email").contains("roles", ["evaluator"]).eq("is_active", true),
    attemptIds.length ? admin.from("proctoring_sessions").select("id, exam_attempt_id, flags, legal_hold, vendor").in("exam_attempt_id", attemptIds) : Promise.resolve({ data: [] as Pick<Tables<"proctoring_sessions">, "id" | "exam_attempt_id" | "flags" | "legal_hold" | "vendor">[] }),
  ]);
  const evaluatorIds = (evaluators ?? []).map((e) => e.id);
  const { data: evalLoads } = evaluatorIds.length ? await admin.from("evaluations").select("evaluator_id, status").in("evaluator_id", evaluatorIds) : { data: [] as { evaluator_id: string | null; status: string }[] };
  const studentIds = Array.from(new Set([...(regs ?? []).map((r) => r.student_id), ...(attempts ?? []).map((a) => a.student_id)]));
  const [{ data: profiles }, { data: enrols }] = await Promise.all([
    studentIds.length ? admin.from("profiles").select("id, full_name, email").in("id", studentIds) : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null }[] }),
    studentIds.length ? admin.from("enrolments").select("id, student_id, enrolment_id").in("student_id", studentIds).eq("batch_id", bs.batch_id) : Promise.resolve({ data: [] as { id: string; student_id: string; enrolment_id: string }[] }),
  ]);
  const nameOf = (id: string) => profiles?.find((p) => p.id === id)?.full_name ?? id.slice(0, 8);
  const enrolOf = (id: string) => enrols?.find((e) => e.student_id === id)?.enrolment_id ?? "—";
  const subjOf = (id: string) => subjects?.find((s) => s.id === id);
  const examOf = (id: string) => exams?.find((e) => e.id === id);

  const submitted = (attempts ?? []).filter((a) => ["submitted", "auto_submitted"].includes(a.status));
  const unassigned = submitted.filter((a) => !(evaluations ?? []).some((e) => e.exam_attempt_id === a.id));
  const byStatus = (evaluations ?? []).reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.status]: (acc[e.status] ?? 0) + 1 }), {});
  const reEvalQueue = (evaluations ?? []).filter((e) => e.status === "re_evaluation" || (e.re_evaluation_request && e.status !== "moderated"));
  const flagged = (attempts ?? []).map((a) => {
    const ps = (psessions ?? []).find((p) => p.exam_attempt_id === a.id);
    const n = ((a.flags as unknown[]) ?? []).length + (((ps?.flags as unknown[]) ?? []).length);
    return { ...a, flagCount: n, session: ps };
  }).sort((a, b) => b.flagCount - a.flagCount);
  const crumbs = [{ label: "Exams", href: "/admin/exams" }, { label: schedule.name }];

  return (
    <div>
      <PageHeader title={schedule.name} crumbs={crumbs} icon={FileText} subtitle={`${bs.batches.programs.code} · ${bs.batches.intake_label} · Semester ${bs.semesters.number} · ${schedule.type.replace("_", "-")} · Registration ${schedule.registration_open ? fmtDateTime(schedule.registration_open) : "—"} → ${schedule.registration_close ? fmtDateTime(schedule.registration_close) : "—"}`}
        actions={
          <ActionDialog title="Add exam" trigger={<Button variant="gold"><Plus /> Add exam</Button>} action={upsertExam.bind(null, scheduleId, null)} submitLabel="Create exam" wide>
            <ExamFields subjects={subjects ?? []} papers={(papers ?? []) as Paper[]} />
          </ActionDialog>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Exams" value={exams?.length ?? 0} icon={FileText} />
        <StatCard label="Registrations" value={regs?.length ?? 0} icon={Ticket} tone="gold" />
        <StatCard label="Submitted attempts" value={submitted.length} icon={UserCheck} tone="green" />
        <StatCard label="Awaiting evaluator" value={unassigned.length} icon={Gavel} tone={unassigned.length ? "maroon" : "muted"} />
        <StatCard label="Flagged attempts" value={flagged.filter((f) => f.flagCount > 0).length} icon={ShieldAlert} tone="muted" />
      </div>

      <Tabs defaultValue="exams">
        <TabsList>
          <TabsTrigger value="exams"><FileText /> Exams</TabsTrigger>
          <TabsTrigger value="registrations"><Ticket /> Registrations</TabsTrigger>
          <TabsTrigger value="evaluation"><Gavel /> Evaluators</TabsTrigger>
          <TabsTrigger value="moderation"><UserCheck /> Moderation</TabsTrigger>
          <TabsTrigger value="proctoring"><ShieldAlert /> Proctoring</TabsTrigger>
        </TabsList>

        <TabsContent value="exams">
          {!exams?.length ? <EmptyState icon={FileText} title="No exams yet" description="Add one exam per subject with its date, duration, paper sets and proctoring settings." /> : (
            <Table>
              <THead><TR><TH>Subject</TH><TH>Date & time</TH><TH>Duration</TH><TH>Paper sets</TH><TH>Proctoring</TH><TH>Marks</TH><TH className="text-right">Actions</TH></TR></THead>
              <TBody>
                {exams.map((e) => {
                  const s = subjOf(e.subject_id); const pc = (e.proctoring_config ?? {}) as PConf;
                  const on = [pc.ai_monitoring && "AI", pc.eye_tracking && "Eye", pc.face_match && "Face", pc.audio && "Audio"].filter(Boolean) as string[];
                  return (
                    <TR key={e.id}>
                      <TD><div className="font-medium">{s?.code}</div><div className="text-xs text-muted-foreground">{s?.name}</div></TD>
                      <TD className="text-xs">{fmtDateTime(e.starts_at)}</TD>
                      <TD>{e.duration_minutes} min <span className="text-xs text-muted-foreground">+{e.grace_minutes} grace</span></TD>
                      <TD>{(e.paper_ids ?? []).length ? <Badge variant="secondary">{(e.paper_ids ?? []).length} set(s)</Badge> : <Badge variant="destructive">none</Badge>}</TD>
                      <TD><div className="flex flex-wrap gap-1">{on.map((o) => <Badge key={o} variant="success">{o}</Badge>)}<Badge variant="muted">tabs ≤ {pc.tab_switch_limit ?? 3}</Badge></div></TD>
                      <TD>{Number(e.pass_marks)}/{Number(e.max_marks)}</TD>
                      <TD className="text-right">
                        <div className="flex justify-end gap-1">
                          <ActionDialog title="Edit exam" trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit exam"><Pencil /></Button>} action={upsertExam.bind(null, scheduleId, e.id)} wide>
                            <ExamFields subjects={subjects ?? []} papers={(papers ?? []) as Paper[]} exam={e} />
                          </ActionDialog>
                          <ActionButton size="icon-sm" variant="ghost" aria-label="Delete exam" icon={Trash2} confirm="Delete this exam?" action={deleteExam.bind(null, scheduleId, e.id)} />
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </TabsContent>

        <TabsContent value="registrations">
          <Section title={`${regs?.length ?? 0} registered students`} actions={<ActionButton variant="outline" icon={Ticket} confirm="Regenerate hall ticket numbers and PDFs for every registration?" action={regenerateHallTickets.bind(null, scheduleId)}>Regenerate hall tickets</ActionButton>}>
            {!regs?.length ? <EmptyState icon={Ticket} title="No registrations" description="Students register from their Exams page during the registration window." /> : (
              <Table>
                <THead><TR><TH>Student</TH><TH>Enrolment ID</TH><TH>Subject</TH><TH>Hall ticket</TH><TH>PDF</TH><TH>Registered</TH></TR></THead>
                <TBody>
                  {regs.map((r) => (
                    <TR key={r.id}>
                      <TD className="font-medium">{nameOf(r.student_id)}</TD>
                      <TD className="font-mono text-xs">{enrolOf(r.student_id)}</TD>
                      <TD>{subjOf(examOf(r.exam_id)?.subject_id ?? "")?.code}</TD>
                      <TD className="font-mono text-xs">{r.hall_ticket_no}</TD>
                      <TD>{r.hall_ticket_pdf_ref ? <Link className="text-xs text-primary hover:underline" href={`/api/admin/certificates/file?bucket=certificates&path=${encodeURIComponent(r.hall_ticket_pdf_ref)}`}>Open</Link> : <span className="text-xs text-muted-foreground">—</span>}</TD>
                      <TD className="text-xs">{fmtDateTime(r.created_at)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Section>
        </TabsContent>

        <TabsContent value="evaluation">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Section title="Evaluator assignment" description="Round-robin by current load: every submitted attempt without an evaluation gets an evaluator." actions={<ActionButton variant="gold" icon={Gavel} disabled={unassigned.length === 0} action={assignEvaluators.bind(null, scheduleId)}>Assign {unassigned.length} script(s)</ActionButton>}>
                {!submitted.length ? <EmptyState icon={Gavel} title="No submitted attempts yet" description="Scripts appear here after students submit their exams." /> : (
                  <Table>
                    <THead><TR><TH>Script</TH><TH>Subject</TH><TH>Submitted</TH><TH>Evaluator</TH><TH>Status</TH></TR></THead>
                    <TBody>
                      {submitted.map((a) => {
                        const ev = (evaluations ?? []).find((e) => e.exam_attempt_id === a.id);
                        return (
                          <TR key={a.id}>
                            <TD className="font-mono text-xs">{a.id.slice(0, 8)} <span className="text-muted-foreground">(anonymised)</span></TD>
                            <TD>{subjOf(examOf(a.exam_id)?.subject_id ?? "")?.code}</TD>
                            <TD className="text-xs">{fmtDateTime(a.submitted_at)}</TD>
                            <TD>{ev?.evaluator_id ? (evaluators ?? []).find((x) => x.id === ev.evaluator_id)?.full_name ?? "—" : <span className="text-xs text-muted-foreground">unassigned</span>}</TD>
                            <TD><StatusBadge status={ev?.status ?? "pending"} /></TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                )}
              </Section>
            </div>
            <div>
              <Section title="Evaluator load" description="Open scripts (assigned + in progress), all schedules.">
                {!evaluators?.length ? <EmptyState icon={UserCheck} title="No evaluators" description="Add staff with the Evaluator role under Users & Roles." /> : (
                  <div className="space-y-3 rounded-xl border bg-card p-3">
                    {evaluators.map((ev) => {
                      const mine = (evalLoads ?? []).filter((l) => l.evaluator_id === ev.id);
                      const open = mine.filter((l) => ["assigned", "in_progress"].includes(l.status)).length;
                      return (
                        <div key={ev.id}>
                          <div className="flex justify-between text-sm"><span className="font-medium">{ev.full_name}</span><span className="text-xs text-muted-foreground">{open} open · {mine.length} total</span></div>
                          <Progress value={Math.min(100, open * 2)} tone={open > 40 ? "gold" : "green"} className="mt-1" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </Section>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="moderation">
          <div className="mb-4 grid gap-3 sm:grid-cols-5">
            {["assigned", "in_progress", "submitted", "moderated", "re_evaluation"].map((s) => <StatCard key={s} label={s.replace("_", " ")} value={byStatus[s] ?? 0} tone={s === "moderated" ? "green" : s === "re_evaluation" ? "maroon" : "muted"} />)}
          </div>
          <Section title="Re-evaluation requests & moderation queue" description="Resolve a request by entering the moderated total; the student is notified automatically.">
            {!reEvalQueue.length && !(evaluations ?? []).some((e) => e.status === "submitted") ? <EmptyState icon={UserCheck} title="Nothing to moderate" description="Submitted evaluations and re-evaluation requests will queue here." /> : (
              <Table>
                <THead><TR><TH>Script</TH><TH>Student</TH><TH>Subject</TH><TH>Evaluator total</TH><TH>Request</TH><TH>Status</TH><TH className="text-right">Resolve</TH></TR></THead>
                <TBody>
                  {[...reEvalQueue, ...(evaluations ?? []).filter((e) => e.status === "submitted" && !reEvalQueue.includes(e))].map((e) => {
                    const a = (attempts ?? []).find((x) => x.id === e.exam_attempt_id);
                    const req = (e.re_evaluation_request ?? null) as { reason?: string; requested_at?: string } | null;
                    const ex = a ? examOf(a.exam_id) : undefined;
                    return (
                      <TR key={e.id}>
                        <TD className="font-mono text-xs">{e.exam_attempt_id.slice(0, 8)}</TD>
                        <TD>{a ? nameOf(a.student_id) : "—"}</TD>
                        <TD>{subjOf(ex?.subject_id ?? "")?.code}</TD>
                        <TD>{e.total ?? "—"} / {Number(ex?.max_marks ?? 0)}</TD>
                        <TD className="max-w-xs text-xs text-muted-foreground">{req?.reason ?? "Moderation"}</TD>
                        <TD><StatusBadge status={e.status} /></TD>
                        <TD className="text-right">
                          <ActionDialog title="Moderate evaluation" description={`Evaluator total ${e.total ?? "—"}. Max marks ${Number(ex?.max_marks ?? 0)}.`} trigger={<Button size="sm" variant="outline">Resolve</Button>} action={moderateEvaluation.bind(null, scheduleId, e.id)} submitLabel="Set moderated total">
                            <Field label="Moderated total" required><Input type="number" name="moderated_total" step="0.5" min={0} max={Number(ex?.max_marks ?? 100)} defaultValue={Number(e.moderated_total ?? e.total ?? 0)} required /></Field>
                            <Field label="Note to student (optional)"><Textarea name="note" placeholder="Reason for change / outcome of re-evaluation" /></Field>
                          </ActionDialog>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </Section>
        </TabsContent>

        <TabsContent value="proctoring">
          <Section title="Proctoring incidents" description="Flags from the exam engine and the proctoring adapter per attempt. Open the proctor console for video, notes and termination." actions={<Button asChild variant="outline"><Link href="/proctor/incidents"><Eye /> Proctor console</Link></Button>}>
            {!attempts?.length ? <EmptyState icon={ShieldAlert} title="No attempts yet" /> : (
              <Table>
                <THead><TR><TH>Student</TH><TH>Subject</TH><TH>Status</TH><TH>Flags</TH><TH>IP</TH><TH>Vendor</TH><TH>Legal hold</TH><TH className="text-right">Review</TH></TR></THead>
                <TBody>
                  {flagged.map((a) => (
                    <TR key={a.id}>
                      <TD>{nameOf(a.student_id)}</TD>
                      <TD>{subjOf(examOf(a.exam_id)?.subject_id ?? "")?.code}</TD>
                      <TD><StatusBadge status={a.status} /></TD>
                      <TD>{a.flagCount > 0 ? <Badge variant={a.flagCount >= 5 ? "destructive" : "gold"}>{a.flagCount} flag(s)</Badge> : <Badge variant="success">clean</Badge>}</TD>
                      <TD className="font-mono text-xs">{a.ip ?? "—"}</TD>
                      <TD className="text-xs">{a.session?.vendor ?? "—"}</TD>
                      <TD>{a.session?.legal_hold ? <Badge variant="destructive">hold</Badge> : <span className="text-xs text-muted-foreground">no</span>}</TD>
                      <TD className="text-right"><Button asChild size="sm" variant="ghost"><Link href={`/proctor/incidents?attempt=${a.id}`}>Open</Link></Button></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
