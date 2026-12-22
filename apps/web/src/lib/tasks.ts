import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { doubtContext, learnerInfo, parseDoubtRoom } from "@/lib/chat/threads";
import type { Tables } from "@/lib/db/types";

/**
 * Faculty task board. Besides tasks a teacher or admin writes, three kinds appear by themselves:
 *   default / recurring  from task_templates, once per subject and period
 *   doubt                a learner's unanswered doubt; closes itself when the teacher replies
 *   ticket               a support ticket assigned to the teacher; closes itself when the ticket is resolved
 * syncTasks() runs when the board or dashboard opens, so it needs no background job. The unique key
 * (assignee, source, source_ref) makes it safe to run any number of times.
 */
export type StaffTask = Tables<"staff_tasks">;
export type TaskStatus = "todo" | "in_progress" | "on_hold" | "done";
export const TASK_CATEGORIES: Record<string, string> = { content: "Lectures & ELM", quiz: "Quizzes", exam: "Question paper", forum: "Discussion", outcomes: "CO / PO", learners: "Learners", doubt: "Doubt", ticket: "Ticket", teaching: "Teaching", other: "Other" };

const DAY = 86_400_000;
/** "2026-W51" / "2026-12" / "once": the period a recurring task belongs to (IST). */
export function periodKey(recurrence: string, now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60_000);
  if (recurrence === "monthly") return ist.toISOString().slice(0, 7);
  if (recurrence === "weekly") {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // Thursday decides the ISO week
    const week = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  }
  return "once";
}
/** Start of the period, so "due in 7 days" counts from Monday (or the 1st), not from when the page was opened. */
export function periodStart(recurrence: string, now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth(), d = ist.getUTCDate();
  const utc = recurrence === "monthly" ? Date.UTC(y, m, 1) : recurrence === "weekly" ? Date.UTC(y, m, d - ((ist.getUTCDay() + 6) % 7)) : Date.UTC(y, m, d);
  return new Date(utc - 330 * 60_000);
}

export async function syncTasks(facultyId: string): Promise<void> {
  const db = createAdminClient();
  const [{ data: tpl }, { data: sf }, { data: tickets }, { data: openAuto }] = await Promise.all([
    db.from("task_templates").select("*").eq("active", true),
    db.from("subject_faculty").select("subject_id, subjects(code)").eq("faculty_id", facultyId),
    db.from("support_tickets").select("id, ticket_no, subject, body, priority, subject_id, status, created_at").eq("assigned_to", facultyId).neq("user_id", facultyId).limit(200),
    db.from("staff_tasks").select("id, source, source_ref, status").eq("assignee_id", facultyId).in("source", ["doubt", "ticket"]).neq("status", "done"),
  ]);
  const subjects = new Map(((sf ?? []) as unknown as { subject_id: string; subjects: { code: string } | null }[]).map((r) => [r.subject_id, r.subjects?.code ?? ""]));
  type NewTask = { assignee_id: string; title: string; details?: string | null; category: string; subject_id?: string | null; priority?: string; source: string; source_ref: string; link?: string | null; due_at?: string | null };
  const rows: NewTask[] = [];

  for (const t of tpl ?? []) {
    const key = periodKey(t.recurrence);
    const due = new Date(periodStart(t.recurrence).getTime() + t.due_in_days * DAY + 12 * 3600_000).toISOString();
    for (const [sid, code] of t.per_subject ? subjects : subjects.size ? new Map([["", ""]]) : []) {
      rows.push({ assignee_id: facultyId, title: code ? `${code}: ${t.title}` : t.title, details: t.details, category: t.category, subject_id: sid || null, source: t.recurrence === "once" ? "default" : "recurring", source_ref: `${t.id}:${sid || "all"}:${key}`, link: t.link?.replace("{subject}", sid) ?? null, due_at: due });
    }
  }

  // Doubts: the last message of the thread came from the learner.
  const waiting = new Set<string>();
  if (subjects.size) {
    const { data: items } = await db.from("content_items").select("id, chapters!inner(modules!inner(subject_id))").in("chapters.modules.subject_id", [...subjects.keys()]).eq("type", "video").limit(5000);
    const mine = new Set((items ?? []).map((i) => i.id));
    const { data: msgs } = await db.from("chat_messages").select("room, sender_id, body, created_at").like("room", "doubt:%").order("created_at", { ascending: false }).limit(2000);
    const seen = new Set<string>();
    for (const m of msgs ?? []) {
      if (seen.has(m.room)) continue;
      seen.add(m.room);
      const r = parseDoubtRoom(m.room);
      if (!r || !mine.has(r.itemId) || m.sender_id !== r.studentId) continue;
      const ref = `${m.room}@${m.created_at}`;
      waiting.add(ref);
      if ((openAuto ?? []).some((o) => o.source === "doubt" && o.source_ref === ref)) continue;
      const [ctx, who] = await Promise.all([doubtContext(r.itemId), learnerInfo(r.studentId)]);
      if (ctx) rows.push({ assignee_id: facultyId, title: `Reply to ${who.name}'s doubt`, details: `${ctx.subjectCode} · ${ctx.chapter}: "${m.body.slice(0, 200)}"`, category: "doubt", subject_id: ctx.subjectId, priority: "high", source: "doubt", source_ref: ref, link: `/faculty/doubts?room=${encodeURIComponent(m.room)}`, due_at: new Date(new Date(m.created_at).getTime() + 2 * DAY).toISOString() });
    }
  }
  for (const t of tickets ?? []) {
    if (t.status === "resolved") continue;
    rows.push({ assignee_id: facultyId, title: `Ticket ${t.ticket_no}: ${t.subject}`, details: t.body.slice(0, 300), category: "ticket", subject_id: t.subject_id, priority: t.priority === "high" ? "high" : "normal", source: "ticket", source_ref: t.id, link: `/helpcenter/${t.id}`, due_at: new Date(new Date(t.created_at).getTime() + 2 * DAY).toISOString() });
  }
  if (rows.length) {
    const { error } = await db.from("staff_tasks").upsert(rows, { onConflict: "assignee_id,source,source_ref", ignoreDuplicates: true });
    if (error) console.warn("[tasks] sync failed", error.message);
  }

  // Close what has been dealt with elsewhere (answered doubt, resolved or reassigned ticket).
  const live = new Set((tickets ?? []).filter((t) => t.status !== "resolved").map((t) => t.id));
  const closed = (openAuto ?? []).filter((o) => (o.source === "doubt" ? !waiting.has(o.source_ref ?? "") : !live.has(o.source_ref ?? ""))).map((o) => o.id);
  if (closed.length) await db.from("staff_tasks").update({ status: "done", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).in("id", closed);
}

export async function myTasks(facultyId: string): Promise<StaffTask[]> {
  const db = createAdminClient();
  const monthAgo = new Date(Date.now() - 30 * DAY).toISOString();
  const { data } = await db.from("staff_tasks").select("*").eq("assignee_id", facultyId).or(`status.neq.done,completed_at.gte.${monthAgo}`).order("due_at", { ascending: true, nullsFirst: false }).limit(400);
  return data ?? [];
}

export const isOverdue = (t: Pick<StaffTask, "due_at" | "status">, now = Date.now()) => t.status !== "done" && t.status !== "on_hold" && !!t.due_at && new Date(t.due_at).getTime() < now;
