import { notFound } from "next/navigation";
import { ClipboardList, ShieldCheck, Users, FileText, CheckCircle2, Clock, Download, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Table, THead, TBody, TR, TH, TD, LinkButton, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Textarea, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime, fmtDate } from "@/lib/utils";
import { getStudentContext, tryAdmin } from "../../_lib/data";
import { Countdown } from "../../_components/countdown";
import { AssignmentUploadForm } from "../../_components/upload-form";
import { SubmitButton } from "../../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../../_components/misc";
import { submitPeerReview, type ResubmissionRule } from "./actions";

type Rubric = { criterion: string; max: number; description?: string }[];

export default async function AssignmentPage({ params }: PageProps<"/student/assignments/[assignmentId]">) {
  const { assignmentId } = await params;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const { data: a } = await supabase.from("assignments").select("*").eq("id", assignmentId).maybeSingle();
  if (!a) notFound();
  const [{ data: subject }, { data: subs }] = await Promise.all([
    supabase.from("subjects").select("id, code, name").eq("id", a.subject_id).maybeSingle(),
    supabase.from("submissions").select("*").eq("assignment_id", assignmentId).eq("student_id", user.id).order("attempt_no", { ascending: false }),
  ]);
  const rubric = (Array.isArray(a.rubric) ? a.rubric : []) as Rubric;
  const rule = (a.resubmission_rule ?? {}) as ResubmissionRule;
  const maxAttempts = 1 + Number(rule.allowed ?? 0);
  const latest = subs?.[0] ?? null;
  const graded = !!latest && latest.marks !== null;
  const now = new Date();
  const due = a.due_at ? new Date(a.due_at) : null;
  const lateUntil = due ? new Date(due.getTime() + Number(rule.late_days ?? 0) * 86400_000) : null;
  const isLate = !!due && now > due;
  const windowClosed = !!lateUntil && now > lateUntil;
  const canSubmit = !readOnly && !graded && (subs?.length ?? 0) < maxAttempts && !windowClosed;
  const fileLinks = await Promise.all((subs ?? []).map(async (s) => {
    if (!s.file_ref) return [s.id, null] as const;
    const { data } = await supabase.storage.from("submissions").createSignedUrl(s.file_ref, 3600);
    return [s.id, data?.signedUrl ?? null] as const;
  }));
  const links = new Map(fileLinks);
  const rubricScores = (latest?.rubric_scores ?? {}) as Record<string, number>;

  // Peer review: two anonymised peer submissions from the same batch (service role; names never shown)
  let peers: { id: string; text_answer: string | null; file_ref: string | null; href: string | null; reviewed: boolean }[] = [];
  const admin = tryAdmin();
  if (a.peer_review && latest && admin && enrolment) {
    const { data: batchStudents } = await admin.from("enrolments").select("student_id").eq("batch_id", enrolment.batch_id).neq("student_id", user.id);
    const ids = (batchStudents ?? []).map((b) => b.student_id);
    if (ids.length) {
      const { data: ps } = await admin.from("submissions").select("id, text_answer, file_ref, peer_reviews, student_id").eq("assignment_id", assignmentId).in("student_id", ids).order("submitted_at").limit(40);
      // deterministic pick: 2 submissions with fewest reviews, excluding ones I already reviewed first
      const sorted = (ps ?? []).map((p) => ({ ...p, reviews: (Array.isArray(p.peer_reviews) ? p.peer_reviews : []) as { reviewer_id: string }[] })).sort((x, y) => x.reviews.length - y.reviews.length);
      const mineDone = sorted.filter((p) => p.reviews.some((r) => r.reviewer_id === user.id));
      const todo = sorted.filter((p) => !p.reviews.some((r) => r.reviewer_id === user.id)).slice(0, Math.max(0, 2 - mineDone.length));
      peers = await Promise.all([...mineDone, ...todo].slice(0, 2).map(async (p) => {
        const { data } = p.file_ref ? await admin.storage.from("submissions").createSignedUrl(p.file_ref, 3600) : { data: null };
        return { id: p.id, text_answer: p.text_answer, file_ref: p.file_ref, href: data?.signedUrl ?? null, reviewed: p.reviews.some((r) => r.reviewer_id === user.id) };
      }));
    }
  }
  const myReviews = (Array.isArray(latest?.peer_reviews) ? latest!.peer_reviews : []) as { scores: Record<string, number>; comment: string; total: number; at: string }[];

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={a.title} subtitle={`${subject?.code ?? ""} · ${subject?.name ?? ""} · ${a.max_marks} marks`} icon={ClipboardList} crumbs={[{ label: "Assignments", href: "/student/assignments" }, { label: subject?.code ?? "Subject", href: `/student/subjects/${a.subject_id}` }, { label: "Assignment" }]}
        actions={<div className="flex flex-wrap gap-2">{a.due_at ? <Countdown to={a.due_at} className="bg-white/15 text-white" /> : null}{a.turnitin_enabled ? <Badge variant="gold"><ShieldCheck className="h-3 w-3" /> Turnitin</Badge> : null}{a.peer_review ? <Badge variant="secondary"><Users className="h-3 w-3" /> Peer review</Badge> : null}</div>} />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Instructions</CardTitle><CardDescription>{a.due_at ? `Due ${fmtDateTime(a.due_at)}` : "No fixed deadline"}{rule.late_days ? ` · late window ${rule.late_days} day(s) with ${rule.late_penalty_percent ?? 0}% penalty` : ""} · {maxAttempts} attempt{maxAttempts === 1 ? "" : "s"} allowed</CardDescription></CardHeader>
            <CardContent><div className="whitespace-pre-wrap text-sm leading-relaxed">{a.instructions || "Follow the rubric below."}</div></CardContent>
          </Card>

          {rubric.length ? (
            <Card>
              <CardHeader><CardTitle className="text-base">Rubric</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <THead><TR><TH>Criterion</TH><TH className="text-right">Max</TH>{graded ? <TH className="text-right">Score</TH> : null}</TR></THead>
                  <TBody>
                    {rubric.map((r, i) => (
                      <TR key={i}><TD><div className="font-medium">{r.criterion}</div>{r.description ? <div className="text-xs text-muted-foreground">{r.description}</div> : null}</TD><TD className="text-right">{r.max}</TD>{graded ? <TD className="text-right font-semibold">{rubricScores[r.criterion] ?? "—"}</TD> : null}</TR>
                    ))}
                  </TBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}

          {/* Graded view */}
          {graded ? (
            <Card className="border-green/40">
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CheckCircle2 className="h-5 w-5 text-green" /> Graded · {latest!.marks} / {a.max_marks}</CardTitle><CardDescription>Graded {fmtDateTime(latest!.graded_at)}</CardDescription></CardHeader>
              <CardContent>{latest!.feedback ? <blockquote className="rounded-xl border-l-4 border-gold bg-sand/50 px-4 py-3 text-sm">{latest!.feedback}</blockquote> : <p className="text-sm text-muted-foreground">No written feedback.</p>}</CardContent>
            </Card>
          ) : null}

          {/* Submission form */}
          {canSubmit ? (
            <Card>
              <CardHeader><CardTitle className="text-base">{subs?.length ? `Resubmit (attempt ${(subs?.length ?? 0) + 1} of ${maxAttempts})` : "Submit your work"}</CardTitle><CardDescription>Files go to secure storage; {a.turnitin_enabled ? "a similarity check runs automatically." : "no similarity check for this assignment."}</CardDescription></CardHeader>
              <CardContent><AssignmentUploadForm assignmentId={assignmentId} attemptNo={(subs?.length ?? 0) + 1} latePenalty={isLate ? Number(rule.late_penalty_percent ?? 0) : null} /></CardContent>
            </Card>
          ) : !graded && !readOnly ? (
            <div className="rounded-2xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">{windowClosed ? "The submission window has closed." : "Resubmission limit reached. Awaiting grading."}</div>
          ) : null}

          {/* Peer review */}
          {a.peer_review && latest ? (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4 text-gold" /> Peer review</CardTitle><CardDescription>Review two anonymised submissions from your batch using the rubric. Your identity is hidden from the author.</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                {peers.length === 0 ? <p className="text-sm text-muted-foreground">No peer submissions are available yet. Check back later.</p> : peers.map((p, i) => (
                  <div key={p.id} className="rounded-xl border p-3">
                    <div className="mb-2 flex items-center justify-between"><span className="font-semibold">Peer submission {String.fromCharCode(65 + i)}</span>{p.reviewed ? <Pill tone="green"><CheckCircle2 className="h-3 w-3" /> Reviewed</Pill> : <Pill tone="gold">To review</Pill>}</div>
                    {p.text_answer ? <div className="mb-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-2 text-sm">{p.text_answer}</div> : null}
                    {p.href ? <LinkButton href={p.href} size="sm" variant="outline"><FileText /> Open file</LinkButton> : null}
                    {!p.reviewed && !readOnly ? (
                      <form action={submitPeerReview} className="mt-3 grid gap-2 sm:grid-cols-2">
                        <input type="hidden" name="submission_id" value={p.id} />
                        <input type="hidden" name="assignment_id" value={assignmentId} />
                        {(rubric.length ? rubric : [{ criterion: "Overall", max: a.max_marks }]).map((r) => (
                          <Field key={r.criterion} label={`${r.criterion} (max ${r.max})`}>
                            <Select name={`score:${r.criterion}`} defaultValue={String(Math.ceil(r.max / 2))}>
                              {Array.from({ length: Math.min(r.max, 20) + 1 }, (_, n) => <option key={n} value={String(Math.round((n * r.max) / Math.min(r.max, 20)))}>{Math.round((n * r.max) / Math.min(r.max, 20))}</option>)}
                            </Select>
                          </Field>
                        ))}
                        <Field label="Comment" className="sm:col-span-2"><Textarea name="comment" rows={2} placeholder="Constructive feedback…" maxLength={2000} /></Field>
                        <div className="sm:col-span-2"><SubmitButton size="sm"><Star /> Submit review</SubmitButton></div>
                      </form>
                    ) : null}
                  </div>
                ))}
                {myReviews.length ? (
                  <div className="rounded-xl bg-sand/60 p-3 text-sm">
                    <div className="mb-1 font-semibold">Reviews received on your work</div>
                    {myReviews.map((r, i) => <div key={i} className="border-t py-1 first:border-0">Peer {i + 1}: <b>{r.total}</b> pts{r.comment ? ` — “${r.comment}”` : ""}</div>)}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Your submissions</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {subs?.length ? subs.map((s) => (
                <div key={s.id} className="rounded-xl border p-3 text-sm">
                  <div className="flex items-center justify-between"><span className="font-semibold">Attempt {s.attempt_no}</span>{s.marks !== null ? <Pill tone="green">{s.marks}/{a.max_marks}</Pill> : <Pill tone="maroon">Submitted</Pill>}</div>
                  <div className="text-xs text-muted-foreground">{fmtDateTime(s.submitted_at)}{due && new Date(s.submitted_at) > due ? " · late" : ""}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {a.turnitin_enabled ? <Pill tone={s.similarity_score !== null ? "green" : "gold"}><ShieldCheck className="h-3 w-3" /> Similarity check: {s.similarity_score !== null ? "done" : "pending"}</Pill> : null}
                    {links.get(s.id) ? <a href={links.get(s.id)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline"><Download className="h-3 w-3" /> My file</a> : null}
                  </div>
                  {s.text_answer ? <details className="mt-1 text-xs"><summary className="cursor-pointer text-muted-foreground">Text answer</summary><div className="mt-1 whitespace-pre-wrap">{s.text_answer}</div></details> : null}
                </div>
              )) : <EmptyState icon={Clock} title="Not submitted yet" className="py-6" />}
            </CardContent>
          </Card>
          <div className="rounded-2xl border bg-card p-4 text-xs text-muted-foreground">
            <div className="mb-1 font-semibold text-foreground">Resubmission rules</div>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>{maxAttempts} attempt{maxAttempts === 1 ? "" : "s"} in total</li>
              <li>{rule.late_days ? `Late submissions accepted up to ${rule.late_days} day(s) after the deadline with a ${rule.late_penalty_percent ?? 0}% penalty` : "No late submissions"}</li>
              <li>Once graded, no further submissions</li>
              {due ? <li>Deadline {fmtDate(due)}{lateUntil && lateUntil > due ? ` · late window ends ${fmtDate(lateUntil)}` : ""}</li> : null}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
