import "server-only";
import { createAdminClient } from "@/lib/supabase/server";

export type Quest = { key: string; title: string; how: string; href: string; xp: number; done: boolean };
type Def = Omit<Quest, "done"> & { check: (id: string) => PromiseLike<number> };

const db = () => createAdminClient();
const n = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
const head = { count: "exact" as const, head: true };

const STUDENT: Def[] = [
  { key: "profile", title: "Add your mobile number", how: "Profile → contact details, so your mentor can reach you.", href: "/me/profile", xp: 20, check: (id) => n(db().from("profiles").select("id", head).eq("id", id).not("mobile", "is", null)) },
  { key: "lesson", title: "Open your first lesson", how: "My subjects → pick a subject → open any chapter.", href: "/student/subjects", xp: 20, check: (id) => n(db().from("content_progress").select("id", head).eq("student_id", id)) },
  { key: "finish", title: "Finish a video or reading", how: "Watch to the end or tick it complete.", href: "/student/subjects", xp: 30, check: (id) => n(db().from("content_progress").select("id", head).eq("student_id", id).eq("completed", true)) },
  { key: "quiz", title: "Take a self-assessment quiz", how: "Quizzes → start any open quiz. You can retry.", href: "/student/quizzes", xp: 40, check: (id) => n(db().from("quiz_attempts").select("id", head).eq("student_id", id).not("submitted_at", "is", null)) },
  { key: "forum", title: "Say hello in a discussion forum", how: "Forums → open a thread → reply, or start your own.", href: "/student/forums", xp: 30, check: async (id) => (await n(db().from("forum_posts").select("id", head).eq("author_id", id))) + (await n(db().from("forum_threads").select("id", head).eq("author_id", id))) },
  { key: "group", title: "Join a study group", how: "Groups → join one for your subject.", href: "/student/groups", xp: 30, check: (id) => n(db().from("group_members").select("group_id", head).eq("user_id", id)) },
  { key: "doubt", title: "Ask a doubt on a video", how: "Under any video, use “Ask a doubt”. Only your teacher sees it.", href: "/student/subjects", xp: 30, check: (id) => n(db().from("chat_messages").select("id", head).eq("sender_id", id).like("room", "doubt:%")) },
  { key: "mentor", title: "Message your mentor", how: "My mentor → send a short hello.", href: "/student/mentor", xp: 30, check: (id) => n(db().from("chat_messages").select("id", head).eq("sender_id", id).like("room", "dm:%")) },
  { key: "class", title: "Join a live class", how: "Live classes → Join opens 15 minutes before start.", href: "/student/classes", xp: 40, check: (id) => n(db().from("attendance").select("id", head).eq("student_id", id).eq("present", true)) },
];

const FACULTY: Def[] = [
  { key: "upload", title: "Upload a lecture or PDF", how: "My subjects → a chapter → Add item.", href: "/faculty/subjects", xp: 40, check: (id) => n(db().from("content_items").select("id", head).eq("created_by", id)) },
  { key: "quiz", title: "Create a quiz", how: "Quizzes → New quiz → pick questions from the bank.", href: "/faculty/quizzes", xp: 40, check: (id) => n(db().from("quizzes").select("id", head).eq("created_by", id)) },
  { key: "outcomes", title: "Write course outcomes (CO)", how: "My subjects → CO / PO → add COs and map them to POs.", href: "/faculty/subjects", xp: 30, check: (id) => n(db().from("subject_outcomes").select("id", head).eq("created_by", id)) },
  { key: "paper", title: "Set a question paper", how: "Question papers → New paper → sections, marks and COs.", href: "/faculty/question-papers/new", xp: 50, check: (id) => n(db().from("question_papers").select("id", head).eq("created_by", id)) },
  { key: "forum", title: "Reply in a discussion forum", how: "Discussion forum → open a thread → reply or pin.", href: "/faculty/forums", xp: 30, check: (id) => n(db().from("forum_posts").select("id", head).eq("author_id", id)) },
  { key: "doubt", title: "Answer a learner's doubt", how: "Doubts → pick a learner → reply.", href: "/faculty/doubts", xp: 30, check: (id) => n(db().from("chat_messages").select("id", head).eq("sender_id", id).like("room", "doubt:%")) },
  { key: "task", title: "Finish a task", how: "My tasks → move a card to Done with a remark.", href: "/faculty/tasks", xp: 20, check: (id) => n(db().from("staff_tasks").select("id", head).eq("assignee_id", id).eq("status", "done")) },
  { key: "advice", title: "Advise a mentor", how: "Students → open a learner who needs attention → Send advice.", href: "/faculty/students?risk=1", xp: 30, check: (id) => n(db().from("mentor_advice").select("id", head).eq("faculty_id", id)) },
];

/** Quests for a role, each ticked off from what the user has actually done. */
export async function questsFor(role: "student" | "faculty", userId: string): Promise<Quest[]> {
  const defs = role === "student" ? STUDENT : FACULTY;
  const counts = await Promise.all(defs.map((d) => d.check(userId).then((x) => x, () => 0)));
  return defs.map((d, i) => ({ key: d.key, title: d.title, how: d.how, href: d.href, xp: d.xp, done: counts[i] > 0 }));
}
