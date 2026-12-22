import "server-only";
import { createAdminClient, type SessionUser } from "@/lib/supabase/server";
import { notifyUsers } from "@/lib/notify";
import type { Json, Tables } from "@/lib/db/types";

/**
 * One support-ticket engine for every role. A ticket is visible to the person who raised it, the faculty and
 * mentor of that learner, the assignee, the helpdesk and admins. Only the helpdesk, admins, the assignee and the
 * learner's faculty can answer. All writes go through here (service role) after these checks.
 */
export type Ticket = Tables<"support_tickets">;
export type TicketReply = { by?: string; by_name?: string; name?: string; role?: string; body: string; at: string };
export const TICKET_CATEGORIES: { value: string; label: string }[] = [
  { value: "academic", label: "Subject / content" },
  { value: "technical", label: "Login, video or app" },
  { value: "exam", label: "Exams & results" },
  { value: "fees", label: "Fees & refunds" },
  { value: "other", label: "Something else" },
];
export const categoryLabel = (c: string) => TICKET_CATEGORIES.find((x) => x.value === c)?.label ?? c.replace(/_/g, " ").replace(/^\w/, (m) => m.toUpperCase());

const has = (u: Pick<SessionUser, "roles">, ...r: string[]) => u.roles.some((x) => r.includes(x));
export const isAgent = (u: Pick<SessionUser, "roles">) => has(u, "helpdesk", "admin", "super_admin");
export const ticketReplies = (t: Pick<Ticket, "replies">) => (Array.isArray(t.replies) ? t.replies : []) as unknown as TicketReply[];

/** Learners this faculty member teaches. */
export async function taughtStudentIds(facultyId: string): Promise<string[]> {
  const db = createAdminClient();
  const { data: sf } = await db.from("subject_faculty").select("batch_id, subjects(program_id)").eq("faculty_id", facultyId);
  const rows = (sf ?? []) as unknown as { batch_id: string | null; subjects: { program_id: string } | null }[];
  const programs = [...new Set(rows.map((r) => r.subjects?.program_id).filter((x): x is string => !!x))];
  if (!programs.length) return [];
  const { data: en } = await db.from("enrolments").select("student_id, program_id, batch_id").in("program_id", programs).limit(5000);
  return [...new Set((en ?? []).filter((e) => rows.some((r) => r.subjects?.program_id === e.program_id && (!r.batch_id || r.batch_id === e.batch_id))).map((e) => e.student_id))];
}
export async function menteeIds(mentorId: string): Promise<string[]> {
  const { data } = await createAdminClient().from("mentor_assignments").select("student_id").eq("mentor_id", mentorId).eq("active", true);
  return (data ?? []).map((r) => r.student_id);
}

export async function ticketAccess(user: SessionUser, t: Pick<Ticket, "user_id" | "assigned_to">): Promise<{ view: boolean; answer: boolean; manage: boolean }> {
  if (isAgent(user)) return { view: true, answer: true, manage: true };
  if (t.assigned_to === user.id) return { view: true, answer: true, manage: true };
  if (t.user_id === user.id) return { view: true, answer: true, manage: false };
  if (has(user, "faculty") && (await taughtStudentIds(user.id)).includes(t.user_id)) return { view: true, answer: true, manage: false };
  if (has(user, "mentor") && (await menteeIds(user.id)).includes(t.user_id)) return { view: true, answer: false, manage: false };
  return { view: false, answer: false, manage: false };
}

/** Everyone who works the queue: helpdesk staff, or the admins while no helpdesk account exists. */
async function agentIds(): Promise<string[]> {
  const db = createAdminClient();
  const { data } = await db.from("profiles").select("id, roles").overlaps("roles", ["helpdesk", "admin", "super_admin"]).eq("is_active", true).limit(100);
  const desk = (data ?? []).filter((p) => p.roles.includes("helpdesk"));
  return (desk.length ? desk : data ?? []).map((p) => p.id);
}

async function describeRequester(userId: string) {
  const db = createAdminClient();
  const [{ data: p }, { data: e }] = await Promise.all([
    db.from("profiles").select("full_name, roles").eq("id", userId).maybeSingle(),
    db.from("enrolments").select("enrolment_id, batch_id, programs(code), batches(intake_label)").eq("student_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const en = e as unknown as { enrolment_id: string; batch_id: string; programs: { code: string } | null; batches: { intake_label: string } | null } | null;
  return { name: p?.full_name ?? "User", who: en ? `${en.programs?.code ?? ""} ${en.batches?.intake_label ?? ""} · ${en.enrolment_id}`.trim() : (p?.roles ?? []).join(", ") || "user", batchId: en?.batch_id ?? null };
}

export type NewTicket = { category: string; subject: string; body: string; priority?: "low" | "normal" | "high"; subject_id?: string | null };

export async function createTicket(user: SessionUser, input: NewTicket): Promise<{ ok: true; id: string; ticket_no: string } | { ok: false; error: string }> {
  const db = createAdminClient();
  const who = await describeRequester(user.id);
  // A subject question goes straight to that subject's faculty (their own batch first); the helpdesk sees it too.
  let assignee: string | null = null;
  if (input.subject_id) {
    const { data: sf } = await db.from("subject_faculty").select("faculty_id, batch_id").eq("subject_id", input.subject_id).order("created_at");
    assignee = (sf ?? []).find((r) => r.batch_id === who.batchId)?.faculty_id ?? (sf ?? [])[0]?.faculty_id ?? null;
  }
  const { data: t, error } = await db.from("support_tickets")
    .insert({ user_id: user.id, category: input.category, subject: input.subject, body: input.body, priority: input.priority ?? "normal", subject_id: input.subject_id ?? null, assigned_to: assignee })
    .select("id, ticket_no").single();
  if (error || !t) return { ok: false, error: error?.message ?? "Could not create the ticket" };
  const no = t.ticket_no ?? "";
  const vars = { ticket_no: no, subject: input.subject, name: who.name, who: who.who, category: categoryLabel(input.category).toLowerCase(), message: input.body.slice(0, 500) };
  await notifyUsers([user.id], { templateKey: "ticket_created", vars, link: `/helpcenter/${t.id}` });
  await notifyUsers([...(await agentIds()), ...(assignee ? [assignee] : [])].filter((id) => id !== user.id), { templateKey: "ticket_new_staff", vars, link: `/helpcenter/${t.id}` });
  return { ok: true, id: t.id, ticket_no: no };
}

export async function replyToTicket(user: SessionUser, id: string, body: string, resolve = false): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("*").eq("id", id).maybeSingle();
  if (!t) return { ok: false, error: "Ticket not found" };
  const access = await ticketAccess(user, t);
  if (!access.answer) return { ok: false, error: "You can read this ticket but not reply to it" };
  const own = t.user_id === user.id;
  const role = own ? "requester" : user.roles.find((r) => ["helpdesk", "faculty", "admin", "super_admin"].includes(r)) ?? "staff";
  const replies = [...ticketReplies(t), { by: user.id, by_name: user.full_name, role, body, at: new Date().toISOString() }];
  const done = resolve && access.manage;
  // The requester writing again reopens a resolved ticket; the first staff answer moves it to "in progress".
  const status = done ? "resolved" : own ? (t.status === "resolved" ? "open" : t.status) : t.status === "open" ? "in_progress" : t.status;
  const { data: upd, error } = await db.from("support_tickets")
    .update({ replies: replies as unknown as Json, status, first_response_at: t.first_response_at ?? (own ? null : new Date().toISOString()), resolved_at: status === "resolved" ? new Date().toISOString() : null })
    .eq("id", id).eq("updated_at", t.updated_at).select("id").maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!upd) return { ok: false, error: "Someone else just updated this ticket. Refresh and try again." };
  const to = own ? (t.assigned_to ? [t.assigned_to] : await agentIds()) : [t.user_id];
  await notifyUsers(to.filter((x) => x !== user.id), { templateKey: "ticket_reply", vars: { ticket_no: t.ticket_no ?? "", subject: t.subject, by: user.full_name, message: body.slice(0, 500) }, link: `/helpcenter/${id}` });
  if (done) await notifyUsers([t.user_id], { templateKey: "ticket_resolved", vars: { ticket_no: t.ticket_no ?? "", subject: t.subject }, link: `/helpcenter/${id}` });
  return { ok: true };
}

export async function updateTicket(user: SessionUser, id: string, patch: { status?: "open" | "in_progress" | "resolved"; assigned_to?: string | null; priority?: "low" | "normal" | "high" }): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("*").eq("id", id).maybeSingle();
  if (!t) return { ok: false, error: "Ticket not found" };
  if (!(await ticketAccess(user, t)).manage) return { ok: false, error: "Not allowed" };
  if (patch.assigned_to !== undefined && !isAgent(user)) return { ok: false, error: "Only the helpdesk can reassign tickets" };
  const { error } = await db.from("support_tickets").update({ ...patch, ...(patch.status ? { resolved_at: patch.status === "resolved" ? new Date().toISOString() : null } : {}) }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  if (patch.status === "resolved" && t.status !== "resolved") await notifyUsers([t.user_id], { templateKey: "ticket_resolved", vars: { ticket_no: t.ticket_no ?? "", subject: t.subject }, link: `/helpcenter/${id}` });
  if (patch.assigned_to && patch.assigned_to !== t.assigned_to) {
    const who = await describeRequester(t.user_id);
    await notifyUsers([patch.assigned_to], { templateKey: "ticket_new_staff", vars: { ticket_no: t.ticket_no ?? "", subject: t.subject, name: who.name, who: who.who, category: categoryLabel(t.category).toLowerCase(), message: t.body.slice(0, 500) }, link: `/helpcenter/${id}` });
  }
  return { ok: true };
}

/** Tickets this person may see, newest activity first. `scope`: their own, or their learners' / the whole queue. */
export async function listTickets(user: SessionUser, scope: "mine" | "team", opts: { status?: string; category?: string; limit?: number; studentId?: string } = {}): Promise<Ticket[]> {
  const db = createAdminClient();
  let q = db.from("support_tickets").select("*").order("updated_at", { ascending: false }).limit(opts.limit ?? 200);
  if (scope === "mine") q = q.eq("user_id", user.id);
  else if (!isAgent(user)) {
    const ids = [...(has(user, "faculty") ? await taughtStudentIds(user.id) : []), ...(has(user, "mentor") ? await menteeIds(user.id) : [])];
    q = ids.length ? q.or(`assigned_to.eq.${user.id},user_id.in.(${ids.slice(0, 600).join(",")})`) : q.eq("assigned_to", user.id);
  }
  if (opts.studentId) q = q.eq("user_id", opts.studentId);
  if (opts.status) q = q.eq("status", opts.status);
  if (opts.category) q = q.eq("category", opts.category);
  const { data } = await q;
  return data ?? [];
}
