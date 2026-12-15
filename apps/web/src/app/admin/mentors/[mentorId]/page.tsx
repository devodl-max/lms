import Link from "next/link";
import { notFound } from "next/navigation";
import { GraduationCap, Users, MessageSquare, AlertTriangle, UsersRound, UserMinus } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { adminCtx, mentorCap } from "../../_components/p2-lib";
import { ActionButton, ActionDialog, SelectionProvider, RowCheck, HeadCheck } from "../../_components/p2-client";
import { ReassignBar } from "../../_components/p2-reassign";
import { reassignLearners, createMentorGroup, unassignLearner } from "../actions";

export default async function MentorDetailPage({ params }: PageProps<"/admin/mentors/[mentorId]">) {
  const { mentorId } = await params;
  const { admin } = await adminCtx();
  const { data: mentor } = await admin.from("profiles").select("id, full_name, email, mobile, is_active, roles").eq("id", mentorId).maybeSingle();
  if (!mentor || !mentor.roles.includes("mentor")) notFound();
  const cap = await mentorCap(admin);
  const [{ data: assigns }, { data: interactions }, { data: others }, { data: groups }] = await Promise.all([
    admin.from("mentor_assignments").select("student_id, batch_id, created_at").eq("mentor_id", mentorId).eq("active", true).order("created_at"),
    admin.from("mentor_interactions").select("id, student_id, channel, note, escalated, occurred_at").eq("mentor_id", mentorId).order("occurred_at", { ascending: false }).limit(20),
    admin.from("profiles").select("id, full_name").contains("roles", ["mentor"]).eq("is_active", true).neq("id", mentorId).order("full_name"),
    admin.from("groups").select("id, name, created_at").eq("type", "mentor").in("id", (await admin.from("group_members").select("group_id").eq("user_id", mentorId).eq("role", "mentor")).data?.map((g) => g.group_id) ?? []),
  ]);
  const studentIds = (assigns ?? []).map((a) => a.student_id);
  const [{ data: profiles }, { data: enrols }, { data: loads }] = await Promise.all([
    studentIds.length ? admin.from("profiles").select("id, full_name, email, last_login_at").in("id", studentIds) : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null; last_login_at: string | null }[] }),
    studentIds.length ? admin.from("enrolments").select("student_id, enrolment_id, status, current_semester, programs(code)").in("student_id", studentIds) : Promise.resolve({ data: [] as { student_id: string; enrolment_id: string; status: string; current_semester: number; programs: unknown }[] }),
    (others ?? []).length ? admin.from("mentor_assignments").select("mentor_id").eq("active", true).in("mentor_id", (others ?? []).map((o) => o.id)).limit(50000) : Promise.resolve({ data: [] as { mentor_id: string }[] }),
  ]);
  const load = studentIds.length;
  const interCount = (interactions ?? []).length;
  const targets = (others ?? []).map((o) => { const l = (loads ?? []).filter((x) => x.mentor_id === o.id).length; return { id: o.id, label: `${o.full_name} (${l}/${cap})`, full: l >= cap }; }).filter((t) => !t.full);

  return (
    <div>
      <PageHeader title={mentor.full_name} crumbs={[{ label: "Mentors", href: "/admin/mentors" }, { label: mentor.full_name }]} icon={GraduationCap} subtitle={`${mentor.email ?? ""} · ${mentor.mobile ?? ""}`}
        actions={
          <ActionDialog title="Create mentor group" description="Creates a mentor-type group containing this mentor and all current learners (used for group chat)." trigger={<Button variant="gold"><UsersRound /> Create mentor group</Button>} action={createMentorGroup.bind(null, mentorId)} submitLabel="Create group">
            <Field label="Group name" required><Input name="name" defaultValue={`${mentor.full_name.split(" ")[0]}'s mentor group`} required /></Field>
          </ActionDialog>
        } />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Learners" value={`${load} / ${cap}`} icon={Users} tone={load >= cap ? "maroon" : "green"} hint={load >= cap ? "cap reached" : load >= cap * 0.9 ? "near cap" : undefined} />
        <StatCard label="Interactions (recent)" value={interCount} icon={MessageSquare} />
        <StatCard label="Escalations" value={(interactions ?? []).filter((i) => i.escalated).length} icon={AlertTriangle} tone="gold" />
        <StatCard label="Mentor groups" value={groups?.length ?? 0} icon={UsersRound} tone="muted" />
      </div>
      <div className="mb-6 rounded-xl border bg-card p-3"><div className="mb-1 flex justify-between text-xs"><span>Load</span><span>{Math.round((load / cap) * 100)}%</span></div><Progress value={Math.min(100, (load / cap) * 100)} tone={load >= cap ? "maroon" : load >= cap * 0.9 ? "gold" : "green"} /></div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title="Learners" description="Select learners to move them to another mentor (bulk).">
            {!assigns?.length ? <EmptyState icon={Users} title="No learners assigned" description="Use “Auto-assign unassigned” on the mentors page or reassign from another mentor." /> : (
              <SelectionProvider>
                <ReassignBar mentors={targets} action={reassignLearners} />
                <Table>
                  <THead><TR><TH className="w-8"><HeadCheck ids={studentIds} /></TH><TH>Student</TH><TH>Enrolment</TH><TH>Status</TH><TH>Last login</TH><TH>Since</TH><TH className="text-right"></TH></TR></THead>
                  <TBody>
                    {assigns.map((a) => {
                      const p = profiles?.find((x) => x.id === a.student_id); const e = enrols?.find((x) => x.student_id === a.student_id);
                      return (
                        <TR key={a.student_id}>
                          <TD><RowCheck id={a.student_id} /></TD>
                          <TD><div className="font-medium">{p?.full_name}</div><div className="text-xs text-muted-foreground">{p?.email}</div></TD>
                          <TD className="font-mono text-xs">{e?.enrolment_id ?? "—"} <Badge variant="muted">{(e?.programs as { code: string } | null)?.code} S{e?.current_semester}</Badge></TD>
                          <TD><StatusBadge status={e?.status} /></TD>
                          <TD className="text-xs">{p?.last_login_at ? fmtDate(p.last_login_at) : "never"}</TD>
                          <TD className="text-xs">{fmtDate(a.created_at)}</TD>
                          <TD className="text-right"><ActionButton size="icon-sm" variant="ghost" aria-label="Unassign" icon={UserMinus} confirm="Unassign this learner from the mentor?" action={unassignLearner.bind(null, mentorId, a.student_id)} /></TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              </SelectionProvider>
            )}
          </Section>
        </div>
        <div>
          <Section title="Recent interactions">
            {!interactions?.length ? <EmptyState icon={MessageSquare} title="No interactions logged" className="py-6" /> : (
              <div className="space-y-2">
                {interactions.map((i) => (
                  <div key={i.id} className="rounded-lg border bg-card p-3 text-sm">
                    <div className="flex items-center justify-between"><span className="font-medium">{profiles?.find((p) => p.id === i.student_id)?.full_name ?? "Learner"}</span><Badge variant={i.escalated ? "destructive" : "secondary"}>{i.channel}{i.escalated ? " · escalated" : ""}</Badge></div>
                    <div className="text-xs text-muted-foreground">{fmtDateTime(i.occurred_at)}</div>
                    {i.note ? <p className="mt-1 text-xs">{i.note}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </Section>
          <Section title="Mentor groups">
            {!groups?.length ? <EmptyState icon={UsersRound} title="No groups" className="py-6" /> : <ul className="space-y-1 text-sm">{groups.map((g) => <li key={g.id} className="rounded-lg border bg-card px-3 py-2">{g.name} <span className="text-xs text-muted-foreground">· {fmtDate(g.created_at)}</span></li>)}</ul>}
          </Section>
          <Button asChild variant="outline" className="w-full"><Link href={`/admin/users?q=${encodeURIComponent(mentor.email ?? "")}`}>Open user record</Link></Button>
        </div>
      </div>
    </div>
  );
}
