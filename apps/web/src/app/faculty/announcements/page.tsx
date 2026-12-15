import { Megaphone, Mail, MessageSquareText, Bell, LayoutDashboard, Clock, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";
import { PageHeader, EmptyState, StatCard } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime, fromNow } from "@/lib/utils";
import { AnnouncementForm, AnnouncementRowActions } from "./announcement-client";

const CH_ICON = { dashboard: LayoutDashboard, email: Mail, sms: MessageSquareText, push: Bell } as const;

/** Subject announcements: dashboard + email/SMS/push, send now or schedule. */
export default async function FacultyAnnouncementsPage() {
  const subjects = await myDistinctSubjects();
  const ids = subjects.map((s) => s.id);
  const supabase = await createClient();
  const { data } = ids.length
    ? await supabase.from("announcements").select("id, title, body, channels, scheduled_at, sent_at, created_at, subject_id").eq("scope", "subject").in("subject_id", ids).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const rows = data ?? [];
  const code = new Map(subjects.map((s) => [s.id, s.code] as const));

  return (
    <div>
      <PageHeader title="Announcements" subtitle="Reach every student of a subject on the dashboard, by email, SMS or push." icon={Megaphone} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Announcements" }]} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Sent" value={rows.filter((r) => r.sent_at).length} icon={CheckCircle2} tone="green" />
        <StatCard label="Scheduled" value={rows.filter((r) => !r.sent_at).length} icon={Clock} tone="gold" />
        <StatCard label="Subjects" value={subjects.length} icon={Megaphone} />
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="self-start lg:col-span-2">
          <CardHeader><CardTitle>New announcement</CardTitle><CardDescription>Students of the subject are notified instantly.</CardDescription></CardHeader>
          <CardContent><AnnouncementForm subjects={subjects.map((s) => ({ id: s.id, code: s.code, name: s.name }))} /></CardContent>
        </Card>
        <div className="space-y-3 lg:col-span-3">
          {!rows.length ? <EmptyState icon={Megaphone} title="No announcements yet" description="Post your first notice to a subject." /> : rows.map((a) => (
            <div key={a.id} className="ssu-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><Badge variant="secondary">{code.get(a.subject_id ?? "") ?? "Subject"}</Badge><span className="truncate font-semibold">{a.title}</span></div>
                  <div className="mt-1 text-xs text-muted-foreground">{a.sent_at ? `Sent ${fromNow(a.sent_at)}` : `Scheduled for ${fmtDateTime(a.scheduled_at)}`}</div>
                </div>
                <AnnouncementRowActions id={a.id} sent={!!a.sent_at} />
              </div>
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
              <div className="mt-2 flex gap-1.5">
                {a.channels.map((c) => { const I = CH_ICON[c as keyof typeof CH_ICON] ?? Bell; return <span key={c} title={c} className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground"><I className="h-3.5 w-3.5" /></span>; })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
