import Link from "next/link";
import { CalendarClock, ClipboardCheck, Download, FileText, History, LockKeyhole, PlayCircle, RefreshCcw, ShieldCheck } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fmtDate, fmtDateTime, fmtTime, cn } from "@/lib/utils";
import { EmptyState, LinkButton, PageHeader, Section, StatCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui/blocks";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { entryState, examOpensAt, registrationState } from "@/lib/exam/time";
import { RegisterButton } from "./_components/register-button";

export const dynamic = "force-dynamic";

type ExamRow = {
  id: string;
  exam_schedule_id: string;
  subject_id: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  grace_minutes: number | null;
  max_marks: number | null;
  enabled: boolean;
  subjects: { code: string; name: string } | null;
};

export default async function StudentExamsPage() {
  const user = await requireRole("student");
  const admin = createAdminClient();
  const now = new Date();

  const { data: enrolments } = await admin
    .from("enrolments")
    .select("id, batch_id, program_id, current_semester, status, enrolment_id, batches(intake_label, programs(code, name))")
    .eq("student_id", user.id);
  const batchIds = (enrolments ?? []).map((e) => e.batch_id);

  const { data: batchSemesters } = batchIds.length
    ? await admin.from("batch_semesters").select("id, batch_id, exam_window_start, exam_window_end, semesters(number)").in("batch_id", batchIds)
    : { data: [] as never[] };
  const bsIds = (batchSemesters ?? []).map((b) => b.id);
  const bsById = new Map((batchSemesters ?? []).map((b) => [b.id, b]));

  const { data: schedules } = bsIds.length
    ? await admin.from("exam_schedules").select("id, name, type, registration_open, registration_close, batch_semester_id, created_at").in("batch_semester_id", bsIds).order("created_at", { ascending: false })
    : { data: [] as never[] };
  const schedIds = (schedules ?? []).map((s) => s.id);

  const { data: examsRaw } = schedIds.length
    ? await admin.from("exams").select("id, exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, grace_minutes, max_marks, enabled, subjects(code, name)").in("exam_schedule_id", schedIds).order("starts_at")
    : { data: [] as never[] };
  const exams = (examsRaw ?? []) as unknown as ExamRow[];
  const examIds = exams.map((e) => e.id);

  const [{ data: regs }, { data: attempts }] = examIds.length
    ? await Promise.all([
        admin.from("exam_registrations").select("exam_id, hall_ticket_no").eq("student_id", user.id).in("exam_id", examIds),
        admin.from("exam_attempts").select("id, exam_id, status, started_at, submitted_at, auto_score").eq("student_id", user.id).in("exam_id", examIds),
      ])
    : [{ data: [] as never[] }, { data: [] as never[] }];
  const regByExam = new Map((regs ?? []).map((r) => [r.exam_id, r]));
  const attemptByExam = new Map((attempts ?? []).map((a) => [a.exam_id, a]));
  const attemptIds = (attempts ?? []).map((a) => a.id);
  const { data: evals } = attemptIds.length ? await admin.from("evaluations").select("exam_attempt_id, status, re_evaluation_request").in("exam_attempt_id", attemptIds) : { data: [] as never[] };
  const evalByAttempt = new Map((evals ?? []).map((e) => [e.exam_attempt_id, e]));

  const registeredCount = exams.filter((e) => regByExam.has(e.id)).length;
  const upcoming = exams.filter((e) => new Date(e.ends_at) >= now && !["submitted", "terminated", "auto_submitted"].includes(attemptByExam.get(e.id)?.status ?? "")).length;
  const completed = (attempts ?? []).filter((a) => ["submitted", "terminated", "auto_submitted"].includes(a.status)).length;
  const reEvals = (evals ?? []).filter((e) => e.status === "re_evaluation" || !!e.re_evaluation_request).length;

  const past = (attempts ?? [])
    .filter((a) => ["submitted", "terminated", "auto_submitted"].includes(a.status))
    .map((a) => ({ attempt: a, exam: exams.find((e) => e.id === a.exam_id), evaluation: evalByAttempt.get(a.id) }))
    .sort((a, b) => (b.attempt.submitted_at ?? "").localeCompare(a.attempt.submitted_at ?? ""));

  return (
    <div>
      <PageHeader
        title="Examinations"
        subtitle="Register for your exams and enter the proctored exam room once the examination cell enables it."
        icon={FileText}
        image="/brand/ssu-iconic-building-wide.webp"
        actions={<LinkButton href="/student/results" variant="gold">Results</LinkButton>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Registered" value={registeredCount} icon={ClipboardCheck} tone="green" />
        <StatCard label="Upcoming" value={upcoming} icon={CalendarClock} tone="gold" />
        <StatCard label="Completed" value={completed} icon={History} tone="maroon" />
        <StatCard label="Re-evaluation" value={reEvals} icon={RefreshCcw} tone="muted" hint="requests in progress" />
      </div>

      {!schedules?.length ? (
        <EmptyState icon={CalendarClock} title="No exam schedules yet" description="When the OL Cell publishes a term-end schedule for your batch it will appear here with the registration window." />
      ) : (
        schedules.map((s) => {
          const sExams = exams.filter((e) => e.exam_schedule_id === s.id);
          const bs = bsById.get(s.batch_semester_id);
          const semNo = (bs?.semesters as { number: number } | null)?.number;
          const regState = registrationState(s, sExams[0]?.starts_at ?? null, now);
          const registeredAll = sExams.length > 0 && sExams.every((e) => regByExam.has(e.id));
          const hallTicket = sExams.map((e) => regByExam.get(e.id)?.hall_ticket_no).find(Boolean);
          return (
            <Section key={s.id}>
              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle className="font-display text-xl">{s.name}</CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{s.type.replace("_", " ")}</Badge>
                      {semNo ? <Badge variant="outline">Semester {semNo}</Badge> : null}
                      <span className="inline-flex items-center gap-1 text-xs">
                        <span className={cn("h-2 w-2 rounded-full", regState === "open" ? "bg-green" : regState === "upcoming" ? "bg-gold" : "bg-destructive")} />
                        Registration {regState}
                        {s.registration_open || s.registration_close ? ` · ${fmtDate(s.registration_open)} – ${fmtDate(s.registration_close)}` : sExams[0] ? ` · until ${fmtDateTime(sExams[0].starts_at)}` : ""}
                      </span>
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {registeredAll ? (
                      <>
                        <Badge variant="success"><ShieldCheck className="h-3 w-3" /> Registered</Badge>
                      </>
                    ) : regState === "open" && sExams.length ? (
                      <RegisterButton scheduleId={s.id} examCount={sExams.length} />
                    ) : (
                      <Button variant="outline" size="sm" disabled><LockKeyhole /> Registration {regState}</Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {!sExams.length ? (
                    <EmptyState title="Exams not scheduled yet" className="py-8" />
                  ) : (
                    <Table>
                      <THead>
                        <TR><TH>Subject</TH><TH>Date</TH><TH>Time</TH><TH>Duration</TH><TH>Status</TH><TH className="text-right">Action</TH></TR>
                      </THead>
                      <TBody>
                        {sExams.map((e) => {
                          const att = attemptByExam.get(e.id);
                          const status = att?.status ?? "not_started";
                          const window = entryState(e, now);
                          const finished = ["submitted", "terminated", "auto_submitted"].includes(status);
                          const canEnter = window === "open" && !finished && (regByExam.has(e.id) || !!att);
                          return (
                            <TR key={e.id}>
                              <TD>
                                <div className="font-medium">{e.subjects?.name ?? "Subject"}</div>
                                <div className="text-xs text-muted-foreground">{e.subjects?.code} · {e.max_marks ?? 70} marks</div>
                              </TD>
                              <TD>{fmtDate(e.starts_at)}</TD>
                              <TD className="whitespace-nowrap">{fmtTime(e.starts_at)} – {fmtDate(e.ends_at) === fmtDate(e.starts_at) ? fmtTime(e.ends_at) : fmtDateTime(e.ends_at)}</TD>
                              <TD>{e.duration_minutes} min</TD>
                              <TD><StatusBadge status={status} /></TD>
                              <TD className="text-right">
                                {finished ? (
                                  <LinkButton href="/student/results" variant="ghost" size="sm">Result</LinkButton>
                                ) : canEnter ? (
                                  <LinkButton href={`/exam/${e.id}/${status === "in_progress" ? "room" : "checks"}`} variant={status === "in_progress" ? "success" : "default"} size="sm">
                                    <PlayCircle /> {status === "in_progress" ? "Resume exam" : "Enter exam"}
                                  </LinkButton>
                                ) : (
                                  <Button size="sm" variant="outline" disabled title={window === "disabled" ? "The examination cell has not enabled this exam yet" : !regByExam.has(e.id) ? "Register first" : window === "upcoming" ? `Opens ${fmtDateTime(examOpensAt(e))}` : "Window closed"}>
                                    {window === "disabled" ? "Not enabled yet" : !regByExam.has(e.id) ? "Register first" : window === "upcoming" ? `Opens ${fmtTime(examOpensAt(e))}, ${fmtDate(examOpensAt(e))}` : "Closed"}
                                  </Button>
                                )}
                              </TD>
                            </TR>
                          );
                        })}
                      </TBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </Section>
          );
        })
      )}

      <Section title="Past attempts" description="Objective questions are auto-graded; subjective answers go to an evaluator, then moderation, then results.">
        {!past.length ? (
          <EmptyState icon={History} title="No attempts yet" description="Your submitted exams and their evaluation progress will be listed here." />
        ) : (
          <Table>
            <THead>
              <TR><TH>Subject</TH><TH>Submitted</TH><TH>Attempt</TH><TH>Evaluation</TH><TH>Re-evaluation</TH><TH className="text-right">Result</TH></TR>
            </THead>
            <TBody>
              {past.map(({ attempt, exam, evaluation }) => {
                const rr = evaluation?.re_evaluation_request as { status?: string; requested_at?: string } | null;
                return (
                  <TR key={attempt.id}>
                    <TD className="font-medium">{exam?.subjects?.name ?? "Subject"}</TD>
                    <TD>{fmtDateTime(attempt.submitted_at)}</TD>
                    <TD><StatusBadge status={attempt.status} /></TD>
                    <TD>{evaluation ? <StatusBadge status={evaluation.status} /> : <Badge variant="muted">auto-graded</Badge>}</TD>
                    <TD>{rr ? <StatusBadge status={rr.status ?? "requested"} /> : <span className="text-xs text-muted-foreground">—</span>}</TD>
                    <TD className="text-right"><Link href="/student/results" className="text-sm font-semibold text-primary hover:underline">View</Link></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Section>
    </div>
  );
}
