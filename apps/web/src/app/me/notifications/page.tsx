import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { fromNow, cn } from "@/lib/utils";
import { markAllRead, markRead } from "./actions";
import { updateNotificationPrefs } from "../profile/actions";
import { resolveNotificationLink } from "@/lib/notification-link";

export default async function NotificationsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data }, { data: me }] = await Promise.all([
    supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("profiles").select("notification_prefs").eq("id", user.id).maybeSingle(),
  ]);
  const rows = data ?? [];
  const prefs = (me?.notification_prefs ?? {}) as { email?: boolean; sms?: boolean };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" subtitle="Everything appears here. Choose which extra copies you also want by email or SMS." icon={Bell} actions={<form action={markAllRead}><Button variant="gold" size="sm" type="submit"><CheckCheck /> Mark all read</Button></form>} />
      <form action={updateNotificationPrefs} className="ssu-card mb-6 space-y-3 p-4" data-testid="notification-prefs">
        <div className="text-sm font-semibold">Also send me reminders and updates by</div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="email" defaultChecked={prefs.email !== false} className="h-4 w-4 accent-[var(--color-maroon)]" /> Email</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="sms" defaultChecked={prefs.sms !== false} className="h-4 w-4 accent-[var(--color-maroon)]" /> SMS</label>
        </div>
        <p className="text-xs text-muted-foreground">Fees, exams, results, class changes, certificates and account security messages are always sent by email and SMS.</p>
        <Button type="submit" size="sm" variant="outline">Save preferences</Button>
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={Bell} title="You're all caught up" description="New class reminders, deadlines, results and announcements will appear here." />
      ) : (
        <ul className="space-y-2">
          {rows.map((n) => (
            <li key={n.id} className={cn("ssu-card flex items-start gap-3 p-4", !n.read_at && "border-l-4 border-l-gold")}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">{n.title}</div>
                  <div className="shrink-0 text-xs text-muted-foreground">{fromNow(n.created_at)}</div>
                </div>
                {n.body ? <p className="text-sm text-muted-foreground">{n.body}</p> : null}
                <div className="mt-2 flex gap-2">
                  {n.link ? <Button asChild size="sm" variant="outline"><Link href={resolveNotificationLink(n.link, user.roles)}>Open</Link></Button> : null}
                  {!n.read_at ? (
                    <form action={markRead}><input type="hidden" name="id" value={n.id} /><Button size="sm" variant="ghost" type="submit">Mark read</Button></form>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
