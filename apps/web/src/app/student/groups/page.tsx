import Link from "next/link";
import { Users, Globe, BookOpen, GraduationCap, FolderKanban, Layers, Plus, ArrowRight, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { SubmitButton } from "../_components/submit-button";
import { ReadOnlyBanner, Pill } from "../_components/misc";
import { joinCommunity, leaveCommunity } from "./actions";

const TYPE_META: Record<string, { label: string; icon: typeof Users; tone: string }> = {
  batch: { label: "Batch", icon: Layers, tone: "from-maroon-dark to-maroon" },
  tutorial: { label: "Tutorial", icon: BookOpen, tone: "from-gold to-gold-light" },
  mentor: { label: "Mentor group", icon: GraduationCap, tone: "from-green to-[#2d7a60]" },
  project: { label: "Project", icon: FolderKanban, tone: "from-maroon to-maroon-light" },
  community: { label: "Community", icon: Globe, tone: "from-ink to-maroon-dark" },
  breakout: { label: "Breakout", icon: Users, tone: "from-gold-light to-sand" },
};

export default async function GroupsPage() {
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: memberships }, { data: communities }] = await Promise.all([
    supabase.from("group_members").select("group_id, role").eq("user_id", user.id),
    supabase.from("groups").select("id, name, type, created_at").eq("type", "community").order("name"),
  ]);
  const myIds = (memberships ?? []).map((m) => m.group_id);
  const { data: groups } = myIds.length ? await supabase.from("groups").select("id, name, type, subject_id, batch_id, created_at").in("id", myIds).order("type") : { data: [] as { id: string; name: string; type: string; subject_id: string | null; batch_id: string | null; created_at: string }[] };
  const { data: counts } = myIds.length ? await supabase.from("group_members").select("group_id").in("group_id", myIds) : { data: [] as { group_id: string }[] };
  const memberCount = new Map<string, number>();
  for (const c of counts ?? []) memberCount.set(c.group_id, (memberCount.get(c.group_id) ?? 0) + 1);
  const mine = groups ?? [];
  const joinable = (communities ?? []).filter((c) => !myIds.includes(c.id));

  return (
    <div>
      <PageHeader title="Groups & wiki" subtitle="Batch, tutorial, mentor and project groups with chat, a shared wiki and files. Join learning communities across programmes." icon={Users} image="/brand/ssu-iconic-building-wide.webp" />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}
      <Section title="My groups">
        {mine.length === 0 ? <EmptyState icon={Users} title="You are not in any group yet" description="Your batch group is created automatically at enrolment. Join a community below." /> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {mine.map((g) => {
              const meta = TYPE_META[g.type] ?? TYPE_META.tutorial;
              return (
                <Link key={g.id} href={`/student/groups/${g.id}`} className="group relative block overflow-hidden rounded-2xl border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg">
                  <div className={cn("relative h-24 w-full bg-gradient-to-br", meta.tone)}>
                    <div className="absolute bottom-3 left-4 flex h-11 w-11 items-center justify-center rounded-xl bg-white/90 text-maroon shadow"><meta.icon className="h-6 w-6" /></div>
                    <div className="absolute right-3 top-3"><Pill className="bg-white/90">{meta.label}</Pill></div>
                  </div>
                  <div className="flex items-center justify-between gap-2 p-4">
                    <div className="min-w-0"><div className="truncate font-semibold">{g.name}</div><div className="text-xs text-muted-foreground">{memberCount.get(g.id) ?? 1} members</div></div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Section>
      <Section title="Learning communities" description="Open, cross-programme groups you can join any time.">
        {(communities ?? []).length === 0 ? <EmptyState icon={Globe} title="No communities yet" description="Admins create cross-program communities (e.g. Entrepreneurship Circle, Coding Club)." /> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {(communities ?? []).map((c) => {
              const joined = myIds.includes(c.id);
              return (
                <div key={c.id} className="ssu-card flex items-center gap-3 p-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink"><Globe className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.name}</div><div className="text-xs text-muted-foreground">Community</div></div>
                  {joined ? (
                    <div className="flex gap-1">
                      <Button asChild size="sm" variant="outline"><Link href={`/student/groups/${c.id}`}>Open</Link></Button>
                      {!readOnly ? <form action={leaveCommunity}><input type="hidden" name="group_id" value={c.id} /><SubmitButton size="icon-sm" variant="ghost" aria-label="Leave"><LogOut /></SubmitButton></form> : null}
                    </div>
                  ) : !readOnly ? (
                    <form action={joinCommunity}><input type="hidden" name="group_id" value={c.id} /><SubmitButton size="sm" variant="gold"><Plus /> Join</SubmitButton></form>
                  ) : null}
                </div>
              );
            })}
            {joinable.length === 0 && (communities ?? []).length ? <p className="text-xs text-muted-foreground">You have joined every community.</p> : null}
          </div>
        )}
      </Section>
    </div>
  );
}
