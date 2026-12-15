import { Megaphone, Globe2, Layers, Users, BookOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { fromNow, fmtDateTime } from "@/lib/utils";
import { renderMarkdown } from "@/lib/markdown";
import { getStudentContext } from "../_lib/data";
import { Pill } from "../_components/misc";

const SCOPE = {
  global: { icon: Globe2, label: "University" },
  program: { icon: Layers, label: "Programme" },
  batch: { icon: Users, label: "Batch" },
  subject: { icon: BookOpen, label: "Subject" },
} as const;

/** All announcements visible to the student (RLS filters by global / programme / batch / subject scope). */
export default async function AnnouncementsPage() {
  await getStudentContext();
  const supabase = await createClient();
  const { data } = await supabase.from("announcements").select("id, title, body, scope, sent_at, subject:subjects(code)").not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(100);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Announcements" subtitle="Notices from the university, your programme, batch and subject faculty." icon={Megaphone} image="/brand/ssu-iconic-building-wide.webp" />
      {!data?.length ? (
        <EmptyState icon={Megaphone} title="No announcements yet" />
      ) : (
        <ul className="space-y-3">
          {data.map((a) => {
            const s = SCOPE[a.scope as keyof typeof SCOPE] ?? SCOPE.global;
            return (
              <li key={a.id} className="ssu-card p-4">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><s.icon className="h-4 w-4" /></span>
                    <span className="font-semibold">{a.title}</span>
                  </div>
                  <span className="flex items-center gap-1.5"><Pill tone="gold">{a.subject?.code ?? s.label}</Pill><span className="text-xs text-muted-foreground" title={fmtDateTime(a.sent_at)}>{fromNow(a.sent_at)}</span></span>
                </div>
                <div className="prose-sm text-sm text-muted-foreground" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.body) }} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
