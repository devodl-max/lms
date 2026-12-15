import { LifeBuoy, Mail, Phone, MessageCircle, CheckCircle2, Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, Section } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { fmtDateTime, fromNow, titleCase } from "@/lib/utils";
import { getStudentContext } from "../_lib/data";
import { SubmitButton } from "../_components/submit-button";
import { createTicket, replyTicket } from "../extras-actions";

type Reply = { by?: string; name?: string; at?: string; body?: string };
type Helpdesk = { email?: string; phone?: string; whatsapp?: string; hours?: string };

/** Technical support: raise and follow tickets, plus helpdesk contacts. */
export default async function SupportPage({ searchParams }: PageProps<"/student/support">) {
  const sp = await searchParams;
  const { user } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: tickets }, { data: hd }] = await Promise.all([
    supabase.from("support_tickets").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(50),
    supabase.from("platform_settings").select("value").eq("key", "helpdesk").maybeSingle(),
  ]);
  const helpdesk: Helpdesk = { email: "odl-support@srisriuniversity.edu.in", phone: "+91-671-XXXXXXX", hours: "Mon–Sat, 9:00–18:00 IST", ...((hd?.value as Helpdesk | null) ?? {}) };
  const error = typeof sp.error === "string" ? sp.error : null;

  return (
    <div>
      <PageHeader title="Help desk" subtitle="Raise a ticket and track replies. Most tickets are answered within one working day." icon={LifeBuoy} image="/brand/ssu-iconic-building-wide.webp" />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          { icon: Mail, label: "Email", value: helpdesk.email, href: `mailto:${helpdesk.email}` },
          { icon: Phone, label: "Phone", value: helpdesk.phone, href: `tel:${helpdesk.phone}` },
          { icon: Clock, label: "Hours", value: helpdesk.hours },
        ].map((c) => (
          <div key={c.label} className="ssu-card flex items-center gap-3 p-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><c.icon className="h-5 w-5" /></div>
            <div className="min-w-0"><div className="text-xs uppercase tracking-wide text-muted-foreground">{c.label}</div>{c.href ? <a href={c.href} className="truncate font-semibold hover:underline">{c.value}</a> : <div className="truncate font-semibold">{c.value}</div>}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2 self-start">
          <CardHeader><CardTitle>New ticket</CardTitle><CardDescription>Tell us what went wrong and where.</CardDescription></CardHeader>
          <CardContent>
            {sp.created ? <p className="mb-3 flex items-center gap-2 rounded-lg bg-green/10 px-3 py-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Ticket created. We will reply here.</p> : null}
            {error ? <p className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
            <form action={createTicket} className="space-y-3">
              <Field label="Category" required>
                <Select name="category" defaultValue="technical">
                  <option value="technical">Technical (login, video, app)</option>
                  <option value="academic">Academic (content, classes)</option>
                  <option value="exam">Exams & results</option>
                  <option value="fees">Fees & refunds</option>
                  <option value="other">Other</option>
                </Select>
              </Field>
              <Field label="Subject" required><Input name="subject" required minLength={4} maxLength={160} placeholder="e.g. Video not loading in Chapter 3" /></Field>
              <Field label="Details" required><Textarea name="body" required minLength={10} rows={5} placeholder="What happened, which page, which device/browser?" /></Field>
              <SubmitButton className="w-full"><MessageCircle /> Submit ticket</SubmitButton>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-3">
          <Section title="My tickets">
            {!tickets?.length ? (
              <EmptyState icon={LifeBuoy} title="No tickets yet" description="Raise one any time — you will be notified when support replies." />
            ) : (
              <div className="space-y-3">
                {tickets.map((t) => {
                  const replies = (Array.isArray(t.replies) ? t.replies : []) as Reply[];
                  return (
                    <details key={t.id} className="ssu-card group p-4">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{t.subject}</div>
                          <div className="text-xs text-muted-foreground">{titleCase(t.category)} · {fromNow(t.created_at)} · {replies.length} repl{replies.length === 1 ? "y" : "ies"}</div>
                        </div>
                        <StatusBadge status={t.status} />
                      </summary>
                      <div className="mt-3 space-y-3 border-t pt-3 text-sm">
                        <p className="whitespace-pre-wrap">{t.body}</p>
                        {replies.map((r, i) => (
                          <div key={i} className={r.by === user.id ? "ml-6 rounded-lg bg-muted p-3" : "mr-6 rounded-lg border-l-4 border-l-gold bg-sand/50 p-3"}>
                            <div className="mb-1 text-xs text-muted-foreground">{r.by === user.id ? "You" : r.name ?? "Support"} · {fmtDateTime(r.at)}</div>
                            <p className="whitespace-pre-wrap">{r.body}</p>
                          </div>
                        ))}
                        <form action={replyTicket} className="flex gap-2">
                          <input type="hidden" name="id" value={t.id} />
                          <Input name="body" required placeholder={t.status === "resolved" ? "Reply to reopen…" : "Add a reply…"} />
                          <SubmitButton variant="outline">Send</SubmitButton>
                        </form>
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
