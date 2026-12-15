import Link from "next/link";
import { GraduationCap, Users, AlertTriangle, Wand2, UserPlus } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress, Avatar } from "@/components/ui/primitives";
import { fmtDate, safeSearch } from "@/lib/utils";
import { adminCtx, mentorCap, spStr } from "../_components/p2-lib";
import { ActionButton, FilterBar } from "../_components/p2-client";
import { autoAssignUnassigned } from "./actions";

export default async function MentorsPage({ searchParams }: PageProps<"/admin/mentors">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const q = safeSearch(spStr(sp, "q"));
  const cap = await mentorCap(admin);
  let query = admin.from("profiles").select("id, full_name, email, mobile, photo_url, is_active, last_login_at").contains("roles", ["mentor"]).order("full_name");
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
  const { data: mentors } = await query.limit(500);
  const ids = (mentors ?? []).map((m) => m.id);
  const [{ data: assigns }, { data: interactions }, { data: enrols }, { data: allAssigned }] = await Promise.all([
    ids.length ? admin.from("mentor_assignments").select("mentor_id").eq("active", true).in("mentor_id", ids).limit(50000) : Promise.resolve({ data: [] as { mentor_id: string }[] }),
    ids.length ? admin.from("mentor_interactions").select("mentor_id").in("mentor_id", ids).gte("occurred_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(50000) : Promise.resolve({ data: [] as { mentor_id: string }[] }),
    admin.from("enrolments").select("student_id").in("status", ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"]).limit(20000),
    admin.from("mentor_assignments").select("student_id").eq("active", true).limit(50000),
  ]);
  const loadOf = (id: string) => (assigns ?? []).filter((a) => a.mentor_id === id).length;
  const interOf = (id: string) => (interactions ?? []).filter((a) => a.mentor_id === id).length;
  const assignedSet = new Set((allAssigned ?? []).map((a) => a.student_id));
  const unassigned = new Set((enrols ?? []).map((e) => e.student_id).filter((s) => !assignedSet.has(s))).size;
  const atCap = (mentors ?? []).filter((m) => loadOf(m.id) >= cap).length;
  const totalLoad = (assigns ?? []).length;

  return (
    <div>
      <PageHeader title="Mentors" subtitle={`One mentor per ${cap} learners (UGC). Load, interactions, reassignment and auto-assignment.`} icon={GraduationCap}
        actions={<>
          <ActionButton variant="gold" icon={Wand2} confirm="Assign a mentor to every active student without one?" action={autoAssignUnassigned}>Auto-assign unassigned ({unassigned})</ActionButton>
          <Button asChild variant="outline"><Link href="/admin/users"><UserPlus /> Add mentor</Link></Button>
        </>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Mentors" value={mentors?.length ?? 0} icon={GraduationCap} />
        <StatCard label="Learners mentored" value={totalLoad} icon={Users} tone="green" />
        <StatCard label="Unassigned students" value={unassigned} tone={unassigned ? "gold" : "muted"} />
        <StatCard label="Mentors at cap" value={atCap} icon={AlertTriangle} tone={atCap ? "maroon" : "muted"} />
      </div>
      <FilterBar><Input name="q" placeholder="Search mentor" defaultValue={q} className="w-56" aria-label="Search mentor" /></FilterBar>
      {!mentors?.length ? <EmptyState icon={GraduationCap} title="No mentors yet" description="Create staff users with the Mentor role under Users & Roles." action={<Button asChild><Link href="/admin/users">Users & Roles</Link></Button>} /> : (
        <Table>
          <THead><TR><TH>Mentor</TH><TH>Status</TH><TH className="w-72">Load vs cap</TH><TH>Interactions (30d)</TH><TH>Last login</TH><TH className="text-right">Actions</TH></TR></THead>
          <TBody>
            {mentors.map((m) => {
              const load = loadOf(m.id); const pctLoad = Math.min(100, Math.round((load / cap) * 100));
              return (
                <TR key={m.id}>
                  <TD><div className="flex items-center gap-3"><Avatar src={m.photo_url} name={m.full_name} size="sm" /><div><Link href={`/admin/mentors/${m.id}`} className="font-medium text-primary hover:underline">{m.full_name}</Link><div className="text-xs text-muted-foreground">{m.email}</div></div></div></TD>
                  <TD>{m.is_active ? <Badge variant="success">active</Badge> : <Badge variant="muted">inactive</Badge>}</TD>
                  <TD>
                    <div className="flex items-center gap-2">
                      <Progress value={pctLoad} tone={load >= cap ? "maroon" : load >= cap * 0.9 ? "gold" : "green"} className="flex-1" />
                      <span className="w-16 text-right text-xs font-semibold">{load}/{cap}</span>
                      {load >= cap ? <Badge variant="destructive"><AlertTriangle className="h-3 w-3" /> cap reached</Badge> : load >= cap * 0.9 ? <Badge variant="gold">near cap</Badge> : null}
                    </div>
                  </TD>
                  <TD>{interOf(m.id)}</TD>
                  <TD className="text-xs">{m.last_login_at ? fmtDate(m.last_login_at) : "never"}</TD>
                  <TD className="text-right"><Button asChild size="sm" variant="outline"><Link href={`/admin/mentors/${m.id}`}>Manage</Link></Button></TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
