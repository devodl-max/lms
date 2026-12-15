import { ListChecks, Star, CheckCircle2, BookOpen, GraduationCap } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Textarea, Field, Select } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { FEEDBACK_KEYS } from "../_lib/feedback";
import { SubmitButton } from "../_components/submit-button";
import { Pill } from "../_components/misc";
import { submitFeedback } from "../extras-actions";

function RatingRow({ name, label }: { name: string; label: string }) {
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
      <legend className="sr-only">{label}</legend>
      <span className="text-sm font-medium">{label}</span>
      <span className="flex flex-row-reverse gap-0.5">
        {[5, 4, 3, 2, 1].map((n) => (
          <label key={n} className="cursor-pointer" title={`${n} star${n > 1 ? "s" : ""}`}>
            <input type="radio" name={name} value={n} className="peer sr-only" />
            <Star className="h-6 w-6 text-muted-foreground/40 peer-checked:fill-gold peer-checked:text-gold hover:text-gold" />
          </label>
        ))}
      </span>
    </fieldset>
  );
}

/** Student feedback loop: end-of-subject and end-of-semester forms feeding faculty analytics. */
export default async function FeedbackPage({ searchParams }: PageProps<"/student/feedback">) {
  const sp = await searchParams;
  const { user, enrolment, semester } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: subjects }, { data: given }] = await Promise.all([
    enrolment && semester ? supabase.from("subjects").select("id, code, name").eq("program_id", enrolment.program_id).eq("semester_id", semester.semester_id).order("code") : Promise.resolve({ data: [] as { id: string; code: string; name: string }[] }),
    supabase.from("feedback_forms").select("id, type, subject_id, created_at").eq("student_id", user.id).order("created_at", { ascending: false }),
  ]);
  const doneSubjects = new Set((given ?? []).filter((g) => g.type === "end_of_subject").map((g) => g.subject_id));
  const pending = (subjects ?? []).filter((s) => !doneSubjects.has(s.id));
  const semesterDone = (given ?? []).some((g) => g.type === "end_of_semester");
  const name = new Map((subjects ?? []).map((s) => [s.id, `${s.code} ${s.name}`] as const));
  const error = typeof sp.error === "string" ? sp.error : null;

  if (!enrolment) return <div><PageHeader title="Feedback" icon={ListChecks} /><EmptyState icon={ListChecks} title="Feedback opens after enrolment" /></div>;

  return (
    <div>
      <PageHeader title="Course feedback" subtitle="Two minutes, anonymous to classmates. Faculty see averages that shape next semester." icon={ListChecks} image="/brand/ssu-iconic-building-wide.webp" />
      {sp.thanks ? <p className="mb-4 flex items-center gap-2 rounded-xl bg-green/10 px-4 py-3 text-sm text-green"><CheckCircle2 className="h-5 w-5" /> Thank you! Your feedback was recorded.</p> : null}
      {error ? <p className="mb-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="pt-5">
            <Tabs defaultValue={pending.length ? "subject" : "semester"}>
              <TabsList>
                <TabsTrigger value="subject"><BookOpen /> End of subject {pending.length ? <span className="rounded-full bg-gold px-1.5 text-[10px] font-bold text-ink">{pending.length}</span> : null}</TabsTrigger>
                <TabsTrigger value="semester"><GraduationCap /> End of semester</TabsTrigger>
              </TabsList>
              <TabsContent value="subject">
                {pending.length === 0 ? (
                  <EmptyState icon={CheckCircle2} title="All subjects rated" description="Thanks for completing every end-of-subject form." />
                ) : (
                  <form action={submitFeedback} className="space-y-3">
                    <input type="hidden" name="type" value="end_of_subject" />
                    <Field label="Subject" required>
                      <Select name="subject_id" required defaultValue={typeof sp.subject === "string" ? sp.subject : pending[0]?.id}>
                        {pending.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                      </Select>
                    </Field>
                    {FEEDBACK_KEYS.map((k) => <RatingRow key={k.key} name={k.key} label={k.label} />)}
                    <Field label="What should we keep or change?"><Textarea name="comments" rows={3} maxLength={3000} /></Field>
                    <SubmitButton>Submit subject feedback</SubmitButton>
                  </form>
                )}
              </TabsContent>
              <TabsContent value="semester">
                {semesterDone ? (
                  <EmptyState icon={CheckCircle2} title="Semester feedback submitted" description="You can add subject-level feedback any time." />
                ) : (
                  <form action={submitFeedback} className="space-y-3">
                    <input type="hidden" name="type" value="end_of_semester" />
                    {FEEDBACK_KEYS.map((k) => <RatingRow key={k.key} name={k.key} label={k.label} />)}
                    <Field label="Overall comments"><Textarea name="comments" rows={3} maxLength={3000} /></Field>
                    <SubmitButton>Submit semester feedback</SubmitButton>
                  </form>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardHeader><CardTitle>Submitted</CardTitle><CardDescription>{given?.length ?? 0} forms</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {!given?.length ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : given.map((g) => (
              <div key={g.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{g.type === "end_of_semester" ? "Semester" : name.get(g.subject_id ?? "") ?? "Subject"}</span>
                <Pill tone="green">{fmtDate(g.created_at)}</Pill>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
