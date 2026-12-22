import { notFound, redirect } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { mySubjectIds, requireFaculty } from "@/lib/faculty/guard";
import { PageHeader } from "@/components/ui/blocks";
import { ThreadView, type ThreadData } from "../thread-view";

export default async function ThreadPage({ params }: PageProps<"/faculty/forums/[threadId]">) {
  const { threadId } = await params;
  const user = await requireFaculty();
  const ids = await mySubjectIds();
  const supabase = await createClient();
  const { data: t } = await supabase.from("forum_threads").select("id, title, body, pinned, locked, likes, reply_count, created_at, subject_id, author_id, author:profiles(full_name, roles), subject:subjects(code, name)").eq("id", threadId).maybeSingle();
  if (!t) redirect("/faculty/forums?gone=1"); // removed thread (e.g. from an old notification)
  if (!t.subject_id || !ids.includes(t.subject_id)) notFound();
  const { data: posts } = await supabase.from("forum_posts").select("id, body, likes, faculty_pinned, parent_id, created_at, author_id, author:profiles(full_name, roles)").eq("thread_id", threadId).order("faculty_pinned", { ascending: false }).order("created_at").limit(1000);
  const data: ThreadData = {
    id: t.id, title: t.title, body: t.body, pinned: t.pinned, locked: t.locked, likes: t.likes, created_at: t.created_at, author: t.author?.full_name ?? "—", authorIsStaff: (t.author?.roles ?? []).some((r) => r !== "student"), subject: `${t.subject?.code} · ${t.subject?.name}`,
    posts: (posts ?? []).map((p) => ({ id: p.id, body: p.body, likes: p.likes, faculty_pinned: p.faculty_pinned, parent_id: p.parent_id, created_at: p.created_at, author: p.author?.full_name ?? "—", mine: p.author_id === user.id, staff: (p.author?.roles ?? []).some((r) => r !== "student") })),
  };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.title} subtitle={`${data.subject} · ${data.posts.length} replies`} icon={MessageSquare} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Discussion Forum", href: "/faculty/forums" }, { label: "Thread" }]} />
      <ThreadView data={data} />
    </div>
  );
}
