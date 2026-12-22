import Link from "next/link";
import { MessageSquare, Pin, Lock, MessagesSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, EmptyState, StatCard } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fromNow } from "@/lib/utils";
import { NewThread } from "./new-thread";

export default async function ForumsPage({ searchParams }: PageProps<"/faculty/forums">) {
  const sp = await searchParams;
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const subject = typeof sp.subject === "string" ? sp.subject : "";
  const q = typeof sp.q === "string" ? sp.q : "";
  const flag = typeof sp.flag === "string" ? sp.flag : "";
  let query = supabase.from("forum_threads").select("id, title, body, pinned, locked, likes, reply_count, created_at, updated_at, subject_id, author:profiles(full_name, roles), subject:subjects(code)").in("subject_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(300);
  if (subject) query = query.eq("subject_id", subject);
  if (q) query = query.ilike("title", `%${q.replace(/[%,]/g, "")}%`);
  if (flag === "pinned") query = query.eq("pinned", true);
  if (flag === "locked") query = query.eq("locked", true);
  if (flag === "unanswered") query = query.eq("reply_count", 0);
  const [{ data: threads }, { data: modules }] = await Promise.all([query, ids.length ? supabase.from("modules").select("id, title, order, subject_id").in("subject_id", ids).order("order") : Promise.resolve({ data: [] as { id: string; title: string; order: number; subject_id: string }[] })]);
  const rows = threads ?? [];

  return (
    <div>
      <PageHeader title="Discussion Forum" subtitle="Course-wise discussion threads for your subjects. Pin, lock, reply and moderate." icon={MessageSquare} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Discussion Forum" }]} actions={<NewThread subjects={subjects.map((s) => ({ id: s.id, code: s.code, name: s.name }))} modules={modules ?? []} />} />
      {sp.gone === "1" ? <p role="status" data-testid="thread-gone" className="mb-4 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2 text-sm">That discussion has been removed. Here are the current threads.</p> : null}
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Threads" value={rows.length} icon={MessagesSquare} />
        <StatCard label="Unanswered" value={rows.filter((t) => t.reply_count === 0).length} icon={MessageSquare} tone={rows.some((t) => t.reply_count === 0) ? "gold" : "muted"} />
        <StatCard label="Pinned" value={rows.filter((t) => t.pinned).length} icon={Pin} tone="green" />
      </div>
      <form className="ssu-card mb-4 flex flex-wrap items-end gap-2 p-3">
        <Select name="subject" defaultValue={subject} aria-label="Subject" className="w-auto min-w-40"><option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</Select>
        <Select name="flag" defaultValue={flag} aria-label="Filter" className="w-auto"><option value="">All threads</option><option value="unanswered">Unanswered</option><option value="pinned">Pinned</option><option value="locked">Locked</option></Select>
        <Input name="q" defaultValue={q} placeholder="Search title" aria-label="Search" className="w-auto" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {rows.length === 0 ? <EmptyState icon={MessageSquare} title="No threads" description="Start a discussion or wait for students to post." /> : (
        <ul className="space-y-2">
          {rows.map((t) => (
            <li key={t.id} className="ssu-card flex items-start gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sand text-sm font-bold text-maroon">{t.reply_count}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/faculty/forums/${t.id}`} className="font-semibold text-primary hover:underline">{t.title}</Link>
                  <Badge variant="outline">{t.subject?.code}</Badge>
                  {t.pinned ? <Badge variant="gold"><Pin className="h-3 w-3" /> Pinned</Badge> : null}
                  {t.locked ? <Badge variant="muted"><Lock className="h-3 w-3" /> Locked</Badge> : null}
                  {t.reply_count === 0 ? <Badge variant="destructive">Unanswered</Badge> : null}
                </div>
                <div className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{t.body}</div>
                <div className="mt-1 text-xs text-muted-foreground">{t.author?.full_name ?? "—"}{(t.author?.roles ?? []).includes("faculty") ? " (faculty)" : ""} · {fromNow(t.updated_at)} · {t.likes} likes</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
