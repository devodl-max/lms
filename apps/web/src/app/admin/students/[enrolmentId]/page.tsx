import { notFound } from "next/navigation";
import Link from "next/link";
import { Users, Mail, Phone, GraduationCap, Wallet, History, Activity, BookOpen, Award, AlertTriangle, IdCard, CalendarCheck , Sparkles } from "lucide-react";
import { PageHeader, StatCard, EmptyState, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar, Progress } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime, inr, pct } from "@/lib/utils";
import { adminCtx } from "../../_components/p1-lib";
import { KeyVal, Pill, Timeline } from "../../_components/p1-ui";
import { StudentActions } from "./student-actions";
import { ADMISSIONS_ENABLED } from "@/lib/features";
import { subjectCompletionForStudent } from "@/lib/analytics/program-progress";

export const dynamic = "force-dynamic";

export default async function StudentPage({ params }: PageProps<"/admin/students/[enrolmentId]">) {
  const { enrolmentId } = await params;
  const { db } = await adminCtx();
  const { data: enr } = await db.from("enrolments").select("*, profiles!enrolments_student_id_fkey(*), programs(id, code, name, duration_semesters, total_credits), batches(id, intake_label, start_date, end_date, status), applications(id, tracking_id)").eq("id", enrolmentId).maybeSingle();
  if (!enr) notFound();
  const p = enr.profiles;
  const sid = enr.student_id;

  const [transitions, mentorRow, mentors, bsRows, invoices, results, quizAttempts, submissions, logs, risk, semesters, subjects] = await Promise.all([
    db.from("status_transitions").select("*").eq("entity_type", "enrolment").eq("entity_id", enr.id).order("created_at", { ascending: false }),
    db.from("mentor_assignments").select("mentor_id, created_at, mentor:mentor_id(full_name, email, mobile)").eq("student_id", sid).eq("active", true).maybeSingle(),
    db.from("profiles").select("id, full_name").contains("roles", ["mentor"]).eq("is_active", true).order("full_name"),
    db.from("batch_semesters").select("id, semester_id, start_date, end_date, semesters(number)").eq("batch_id", enr.batch_id),
    db.from("invoices").select("*, payments(receipt_no, amount, status, gateway, created_at)").eq("student_id", sid).order("created_at", { ascending: false }),
    db.from("results").select("*, subjects(code, name), batch_semesters(semesters(number))").eq("enrolment_id", enr.id).order("created_at"),
    db.from("quiz_attempts").select("score, max_score, passed, submitted_at").eq("student_id", sid).not("submitted_at", "is", null),
    db.from("submissions").select("id, marks, graded_at, assignments(max_marks, title)").eq("student_id", sid),
    db.from("activity_logs").select("id, action, entity_type, created_at, ip").eq("user_id", sid).order("created_at", { ascending: false }).limit(15),
    db.rpc("dropout_risk", { p_student_id: sid }),
    db.from("semesters").select("number, credits_required").eq("program_id", enr.program_id).order("number"),
    db.from("subjects").select("id, code, name, semester_id").eq("program_id", enr.program_id).order("code"),
  ]);

  const completion = await subjectCompletionForStudent(db, enr.program_id, sid, enr.current_semester);
  // Attendance: completed sessions of this batch vs. attendance rows.
  const bsIds = (bsRows.data ?? []).map((b) => b.id);
  let attendancePct = 0, sessionsDone = 0, attended = 0;
  if (bsIds.length) {
    const { data: sess } = await db.from("sessions").select("id").in("batch_semester_id", bsIds).eq("status", "completed");
    sessionsDone = sess?.length ?? 0;
    if (sessionsDone) {
      const { count } = await db.from("attendance").select("id", { count: "exact", head: true }).eq("student_id", sid).eq("present", true).in("session_id", (sess ?? []).map((s) => s.id));
      attended = count ?? 0;
      attendancePct = Math.round((attended / sessionsDone) * 100);
    }
  }

  // Chapters for unlock dialog (program's subjects → modules → chapters).
  const subjectIds = (subjects.data ?? []).map((s) => s.id);
  const { data: modules } = subjectIds.length ? await db.from("modules").select("id, subject_id, title").in("subject_id", subjectIds) : { data: [] };
  const moduleIds = (modules ?? []).map((m) => m.id);
  const { data: chapters } = moduleIds.length ? await db.from("chapters").select("id, title, module_id").in("module_id", moduleIds).order("order") : { data: [] };
  const chapterOptions = (chapters ?? []).map((c) => {
    const m = (modules ?? []).find((x) => x.id === c.module_id);
    const s = (subjects.data ?? []).find((x) => x.id === m?.subject_id);
    return { value: c.id, label: `${s?.code ?? ""} › ${m?.title ?? ""} › ${c.title}` };
  });

  const qa = quizAttempts.data ?? [];
  const quizAvg = qa.length ? Math.round(qa.reduce((s, a) => s + (Number(a.score ?? 0) / Math.max(1, Number(a.max_score ?? 1))) * 100, 0) / qa.length) : 0;
  const subs = submissions.data ?? [];
  const graded = subs.filter((s) => s.graded_at);
  const riskJ = (risk.data as { score?: number; level?: string; reasons?: string[] } | null) ?? {};
  const creditsRequired = enr.programs?.total_credits || (semesters.data ?? []).reduce((s, x) => s + x.credits_required, 0);
  const mentor = (mentorRow.data as unknown as { mentor_id: string; created_at: string; mentor: { full_name: string; email: string | null; mobile: string | null } | null } | null) ?? null;
  const dueTotal = (invoices.data ?? []).filter((i) => i.status === "due" || i.status === "overdue").reduce((s, i) => s + Number(i.amount), 0);
  const paidTotal = (invoices.data ?? []).flatMap((i) => i.payments ?? []).filter((x) => x.status === "captured").reduce((s, x) => s + Number(x.amount), 0);

  return (
    <div>
      <PageHeader
        title={p?.full_name ?? "Student"} subtitle={`${enr.programs?.name} · ${enr.batches?.intake_label} · Semester ${enr.current_semester}`} icon={Users}
        crumbs={[{ label: "Students", href: "/admin/students" }, { label: enr.enrolment_id }]}
        actions={<><Link href={`/admin/students/${enrolmentId}/insights`} className="inline-flex items-center gap-1.5 rounded-lg bg-gold px-3 py-1.5 text-sm font-semibold text-ink" data-testid="insights-link"><Sparkles className="h-4 w-4" /> Learning dashboard</Link><StatusBadge status={enr.status} className="bg-white/90 text-sm" /></>}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Attendance" value={pct(attendancePct)} hint={`${attended}/${sessionsDone} completed sessions`} icon={CalendarCheck} tone={attendancePct >= 75 ? "green" : "gold"} />
        <StatCard label="Credits earned" value={`${enr.credits_earned}/${creditsRequired}`} hint={enr.cgpa ? `CGPA ${enr.cgpa}` : undefined} icon={Award} />
        <StatCard label="Fees due" value={inr(dueTotal)} hint={`Paid ${inr(paidTotal)}`} icon={Wallet} tone={dueTotal ? "gold" : "green"} />
        <StatCard label="Dropout risk" value={riskJ.level ?? "low"} hint={`score ${riskJ.score ?? 0}`} icon={AlertTriangle} tone={riskJ.level === "high" ? "maroon" : riskJ.level === "medium" ? "gold" : "green"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-wrap items-start gap-4 pt-5">
              <Avatar src={p?.photo_url} name={p?.full_name} size="xl" />
              <div className="min-w-0 flex-1">
                <div className="font-display text-xl font-semibold">{p?.full_name}</div>
                <div className="font-mono text-sm text-primary">{enr.enrolment_id}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Pill tone="muted" icon={Mail}>{p?.email}</Pill>
                  {p?.mobile ? <Pill tone="muted" icon={Phone}>{p.mobile}</Pill> : null}
                  {enr.workspace_email ? <Pill tone="green" icon={Mail}>{enr.workspace_email}</Pill> : <Pill tone="gold">No workspace email</Pill>}
                  {p?.aadhaar_verified ? <Pill tone="green">Aadhaar verified</Pill> : null}
                  {enr.id_card_ref ? <Pill tone="green" icon={IdCard}>ID card</Pill> : <Pill tone="muted" icon={IdCard}>No ID card</Pill>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
                  <KeyVal label="Program">{enr.programs?.code} · {enr.programs?.name}</KeyVal>
                  <KeyVal label="Batch">{enr.batches?.intake_label} <span className="text-xs text-muted-foreground">({enr.batches?.status})</span></KeyVal>
                  <KeyVal label="Batch dates">{fmtDate(enr.batches?.start_date)} – {fmtDate(enr.batches?.end_date)}</KeyVal>
                  <KeyVal label="Enrolled on">{fmtDate(enr.created_at)}</KeyVal>
                  <KeyVal label="DOB">{fmtDate(p?.dob)}</KeyVal>
                  <KeyVal label="Gender / category">{p?.gender ?? "—"} / {p?.category ?? "—"}</KeyVal>
                  <KeyVal label="Last login">{p?.last_login_at ? fmtDateTime(p.last_login_at) : "Never"}</KeyVal>
                  <KeyVal label="Application">{enr.applications ? (ADMISSIONS_ENABLED ? <Link href={`/admin/admissions/${enr.applications.id}`} className="text-primary hover:underline">{enr.applications.tracking_id}</Link> : enr.applications.tracking_id) : "Admissions portal"}</KeyVal>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><BookOpen className="h-4 w-4" /> Learning summary</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div><div className="mb-1 flex justify-between"><span>Quiz average</span><b>{quizAvg}%</b></div><Progress value={quizAvg} tone={quizAvg >= 60 ? "green" : "gold"} /><div className="mt-1 text-xs text-muted-foreground">{qa.length} attempt(s) · {qa.filter((a) => a.passed).length} passed</div></div>
                <div><div className="mb-1 flex justify-between"><span>Assignments</span><b>{graded.length}/{subs.length} graded</b></div><Progress value={subs.length ? (graded.length / subs.length) * 100 : 0} /></div>
                <div><div className="mb-1 flex justify-between"><span>Attendance</span><b>{attendancePct}%</b></div><Progress value={attendancePct} tone={attendancePct >= 75 ? "green" : "gold"} /></div>
                {(riskJ.reasons ?? []).length ? <ul className="rounded-lg bg-gold/10 p-2 text-xs">{(riskJ.reasons ?? []).map((r, i) => <li key={i} className="flex items-center gap-1"><AlertTriangle className="h-3 w-3 text-gold" /> {r}</li>)}</ul> : null}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><GraduationCap className="h-4 w-4" /> Mentor</CardTitle></CardHeader>
              <CardContent className="text-sm">
                {mentor?.mentor ? (
                  <div>
                    <div className="font-semibold">{mentor.mentor.full_name}</div>
                    <div className="text-xs text-muted-foreground">{mentor.mentor.email} · {mentor.mentor.mobile ?? "no mobile"}</div>
                    <div className="mt-1 text-xs text-muted-foreground">Since {fmtDate(mentor.created_at)}</div>
                  </div>
                ) : <p className="text-muted-foreground">No active mentor.</p>}
              </CardContent>
            </Card>
          </div>

          <Card data-testid="learning-progress">
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><BookOpen className="h-4 w-4" /> Learning progress</CardTitle></CardHeader>
            <CardContent>
              {completion.length === 0 ? <p className="text-sm text-muted-foreground">No published content yet.</p> : (
                <ul className="space-y-2 text-sm">
                  {completion.map((c) => (
                    <li key={c.code} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[70px_1fr_160px_70px]">
                      <span className="text-xs text-muted-foreground">Sem {c.semester}</span>
                      <span className="min-w-0 truncate"><span className="font-mono text-xs">{c.code}</span> {c.name}</span>
                      <Progress value={c.pct} tone={c.pct >= 75 ? "green" : c.pct >= 40 ? "gold" : "maroon"} className="h-2" aria-label={`${c.code} completion ${c.pct}%`} />
                      <span className="text-right tabular-nums">{c.pct}% <span className="text-[11px] text-muted-foreground">({c.done}/{c.total})</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Award className="h-4 w-4" /> Results</CardTitle></CardHeader>
            <CardContent>
              {(results.data ?? []).length === 0 ? <EmptyState icon={Award} title="No results yet" className="py-6" /> : (
                <Table>
                  <THead><TR><TH>Sem</TH><TH>Subject</TH><TH>Internal</TH><TH>External</TH><TH>Total</TH><TH>Grade</TH><TH>Status</TH></TR></THead>
                  <TBody>
                    {(results.data ?? []).map((r) => (
                      <TR key={r.id}>
                        <TD>{r.batch_semesters?.semesters?.number}</TD>
                        <TD><b>{r.subjects?.code}</b> <span className="text-xs text-muted-foreground">{r.subjects?.name}</span></TD>
                        <TD>{r.internal_marks}</TD><TD>{r.external_marks}</TD><TD className="font-semibold">{r.total}</TD><TD>{r.grade ?? "—"}</TD>
                        <TD><StatusBadge status={r.status} />{r.published ? null : <span className="ml-1 text-[10px] text-muted-foreground">unpublished</span>}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wallet className="h-4 w-4" /> Fee ledger</CardTitle></CardHeader>
            <CardContent>
              {(invoices.data ?? []).length === 0 ? <EmptyState icon={Wallet} title="No invoices" className="py-6" /> : (
                <Table>
                  <THead><TR><TH>Invoice</TH><TH>Description</TH><TH>Amount</TH><TH>Due</TH><TH>Status</TH><TH>Receipts</TH></TR></THead>
                  <TBody>
                    {(invoices.data ?? []).map((inv) => (
                      <TR key={inv.id}>
                        <TD className="font-mono text-xs">{inv.invoice_no}</TD>
                        <TD className="text-xs">{inv.description}</TD>
                        <TD className="font-semibold">{inr(inv.amount)}</TD>
                        <TD className="text-xs">{fmtDate(inv.due_at)}</TD>
                        <TD><StatusBadge status={inv.status} /></TD>
                        <TD className="text-xs">{(inv.payments ?? []).map((x, i) => <div key={i}>{x.receipt_no} · {inr(x.amount)} · {x.gateway}</div>)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Actions</CardTitle><CardDescription>All actions are audit-logged.</CardDescription></CardHeader>
            <CardContent>
              <StudentActions
                id={enr.id} status={enr.status} currentSemester={enr.current_semester} maxSemester={(semesters.data ?? []).length || enr.programs?.duration_semesters || 4}
                mentors={(mentors.data ?? []).map((m) => ({ value: m.id, label: m.full_name }))} currentMentorId={mentor?.mentor_id ?? null}
                chapters={chapterOptions} idCardRef={enr.id_card_ref}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" /> Lifecycle timeline</CardTitle></CardHeader>
            <CardContent>
              {(transitions.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No transitions recorded.</p> : (
                <Timeline items={(transitions.data ?? []).map((t) => ({ title: <span>{t.from_status ?? "—"} → <b>{t.to_status}</b></span>, meta: fmtDateTime(t.created_at), body: t.reason, tone: ["SUSPENDED", "WITHDRAWN", "BACKLOG"].includes(t.to_status) ? "red" : "green" }))} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4" /> Activity log</CardTitle></CardHeader>
            <CardContent>
              {(logs.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : (
                <ul className="space-y-1 text-xs">
                  {(logs.data ?? []).map((l) => <li key={l.id} className="flex justify-between gap-2"><span className="truncate font-mono">{l.action}</span><span className="shrink-0 text-muted-foreground">{fmtDateTime(l.created_at)}</span></li>)}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
