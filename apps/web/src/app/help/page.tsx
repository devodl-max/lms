import Link from "next/link";
import type { Metadata } from "next";
import { LifeBuoy, Compass, Route, ClipboardCheck, GraduationCap, Users, BookOpenCheck, ShieldCheck, Map, Mail, type LucideIcon } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/blocks";
import { StudyFlow } from "@/components/study-flow";
import { createAdminClient } from "@/lib/supabase/server";
import { renderMarkdown, mdToText } from "@/lib/markdown";
import type { Tables } from "@/lib/db/types";

export const metadata: Metadata = { title: "Help centre" };
export const revalidate = 300;

const AUDIENCES: { key: string; label: string; icon: LucideIcon }[] = [
  { key: "student", label: "Students", icon: GraduationCap },
  { key: "faculty", label: "Faculty", icon: BookOpenCheck },
  { key: "mentor", label: "Mentors", icon: Users },
  { key: "admin", label: "Admin / OL Cell", icon: ShieldCheck },
];

const QUICK: { icon: LucideIcon; title: string; text: string; href: string }[] = [
  { icon: Compass, title: "Navigation", text: "Sidebar per role · Dashboard first · Help & Site map at the bottom", href: "/sitemap" },
  { icon: Route, title: "Learning flow", text: "Enrol → Learn in 4 quadrants → Exams → Promotion → Degree", href: "#study-flow" },
  { icon: ClipboardCheck, title: "Assessment rules", text: "Internal 30% (quiz/assignment/forum/attendance) + Term-end 70% · Pass 40%", href: "/policies" },
];

export default async function HelpPage() {
  let articles: Pick<Tables<"help_articles">, "slug" | "audience" | "title" | "body_md" | "order">[] = [];
  try {
    const { data } = await createAdminClient().from("help_articles").select("slug, audience, title, body_md, order").order("order");
    articles = data ?? [];
  } catch {
    /* table may be empty / unseeded */
  }
  const forAudience = (a: string) => articles.filter((x) => x.audience === a || x.audience === "all");

  return (
    <PublicShell wide>
      <PublicHero image="/brand/ssu-campus.webp" title="Help centre" subtitle="How the portal works, in pictures. Pick your role for step-by-step guides." icon={LifeBuoy} />

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {QUICK.map((q) => (
          <Link key={q.title} href={q.href} className="flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><q.icon className="h-5 w-5" /></div>
            <div><div className="font-semibold">{q.title}</div><div className="text-xs text-muted-foreground">{q.text}</div></div>
          </Link>
        ))}
      </div>

      <section id="study-flow" className="mb-10">
        <h2 className="font-display text-2xl font-semibold">Study flow</h2>
        <p className="mb-4 text-sm text-muted-foreground">From enrolment to alumni — the whole journey on one page.</p>
        <StudyFlow />
      </section>

      <section>
        <h2 className="font-display text-2xl font-semibold">Guides by role</h2>
        <Tabs defaultValue="student" className="mt-3">
          <TabsList className="h-auto flex-wrap">
            {AUDIENCES.map((a) => (
              <TabsTrigger key={a.key} value={a.key}><a.icon /> {a.label}</TabsTrigger>
            ))}
          </TabsList>
          {AUDIENCES.map((a) => {
            const list = forAudience(a.key);
            return (
              <TabsContent key={a.key} value={a.key}>
                {list.length === 0 ? (
                  <EmptyState icon={a.icon} title={`No ${a.label.toLowerCase()} guides published yet`} description="Admins add articles under Admin → Settings → Help articles. Meanwhile the study-flow above and the site map cover the basics." action={<Link href="/sitemap" className="text-sm font-semibold text-primary underline">Open site map</Link>} />
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {list.map((art) => (
                      <details key={art.slug} className="group rounded-2xl border bg-card p-4 shadow-sm open:shadow-md">
                        <summary className="flex cursor-pointer list-none items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-maroon"><a.icon className="h-5 w-5" /></div>
                          <div className="min-w-0 flex-1"><div className="font-semibold">{art.title}</div><div className="text-xs text-muted-foreground group-open:hidden">{mdToText(art.body_md)}</div></div>
                        </summary>
                        <div className="mt-3 border-t pt-3 text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(art.body_md) }} />
                      </details>
                    ))}
                  </div>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      </section>

      <section className="mt-10 grid gap-4 rounded-2xl border bg-sand/40 p-5 sm:grid-cols-3">
        <div className="flex items-center gap-3"><Mail className="h-6 w-6 text-primary" /><div className="text-sm"><div className="font-semibold">Technical support</div><a href="mailto:lms.support@srisriuniversity.edu.in" className="text-primary underline">lms.support@srisriuniversity.edu.in</a></div></div>
        <div className="flex items-center gap-3"><LifeBuoy className="h-6 w-6 text-primary" /><div className="text-sm"><div className="font-semibold">Raise a ticket</div><Link href="/student/support" className="text-primary underline">Student → Support</Link></div></div>
        <div className="flex items-center gap-3"><Map className="h-6 w-6 text-primary" /><div className="text-sm"><div className="font-semibold">Every page, listed</div><Link href="/sitemap" className="text-primary underline">Site map</Link></div></div>
      </section>
    </PublicShell>
  );
}
