import { GraduationCap, Mail, Phone, PhoneCall, History, AlertTriangle } from "lucide-react";
import type { DirectoryRow } from "@/lib/directory";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field } from "@/components/ui/input";
import { Avatar } from "@/components/ui/primitives";
import { fmtDateTime, titleCase } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { ChatPanel } from "../_components/chat-panel";
import { SubmitButton } from "../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../_components/misc";
import { requestCall } from "./actions";

export default async function MentorPage() {
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const { data: ma } = await supabase.from("mentor_assignments").select("mentor_id, created_at").eq("student_id", user.id).eq("active", true).limit(1).maybeSingle();
  if (!ma) {
    return (
      <div>
        <PageHeader title="My mentor" icon={GraduationCap} image="/brand/ssu-iconic-building-wide.webp" />
        <EmptyState icon={GraduationCap} title="No mentor assigned yet" description="Every learner gets a mentor (max 250 learners per mentor). You will be notified once assigned." />
      </div>
    );
  }
  const [{ data: mentor }, { data: interactions }] = await Promise.all([
    supabase.from("directory").select("id, full_name, email, mobile, photo_url").eq("id", ma.mentor_id).maybeSingle().overrideTypes<DirectoryRow | null, { merge: false }>(),
    supabase.from("mentor_interactions").select("*").eq("student_id", user.id).eq("mentor_id", ma.mentor_id).order("occurred_at", { ascending: false }).limit(50),
  ]);
  const room = `dm:${[user.id, ma.mentor_id].sort().join(":")}`;

  return (
    <div>
      <PageHeader title="My mentor" subtitle="Your academic mentor tracks your progress and helps when you are stuck. Message, call or request a slot." icon={GraduationCap} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
              <Avatar src={mentor?.photo_url} name={mentor?.full_name} size="xl" />
              <div><div className="font-display text-xl font-semibold">{mentor?.full_name}</div><div className="text-xs text-muted-foreground">Mentor since {fmtDateTime(ma.created_at)}</div></div>
              <div className="flex flex-wrap justify-center gap-2">
                {mentor?.email ? <Button asChild variant="outline" size="sm"><a href={`mailto:${mentor.email}`}><Mail /> Email</a></Button> : null}
                {mentor?.mobile ? <Button asChild variant="outline" size="sm"><a href={`tel:${mentor.mobile}`}><Phone /> Call</a></Button> : null}
              </div>
            </CardContent>
          </Card>
          {!readOnly ? (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><PhoneCall className="h-4 w-4 text-green" /> Request a call</CardTitle><CardDescription>Your mentor will confirm a slot.</CardDescription></CardHeader>
              <CardContent>
                <form action={requestCall} className="space-y-3">
                  <Field label="Preferred time"><Input name="preferred" placeholder="e.g. Weekdays after 7 pm" maxLength={100} /></Field>
                  <Field label="What do you want to discuss?"><Textarea name="note" rows={3} maxLength={1000} /></Field>
                  <SubmitButton className="w-full" variant="success"><PhoneCall /> Send request</SubmitButton>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
        <div className="lg:col-span-2 space-y-4">
          <ChatPanel room={room} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title={`Chat with ${mentor?.full_name ?? "mentor"}`} facultyIds={[ma.mentor_id]} readOnly={readOnly} height="h-[460px]" />
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4 text-primary" /> Interaction history</CardTitle><CardDescription>Calls, emails, meetings and requests logged by you or your mentor.</CardDescription></CardHeader>
            <CardContent>
              {(interactions ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No interactions logged yet.</p> : (
                <ol className="relative space-y-3 border-l-2 border-muted pl-4">
                  {(interactions ?? []).map((i) => (
                    <li key={i.id} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-3 w-3 rounded-full bg-primary ring-4 ring-card" />
                      <div className="flex flex-wrap items-center gap-2 text-xs"><Pill tone={i.channel === "request" ? "gold" : "maroon"}>{titleCase(i.channel)}</Pill><span className="text-muted-foreground">{fmtDateTime(i.occurred_at)}</span>{i.escalated ? <Pill tone="red"><AlertTriangle className="h-3 w-3" /> Escalated</Pill> : null}</div>
                      {i.note ? <p className="mt-1 text-sm">{i.note}</p> : null}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
