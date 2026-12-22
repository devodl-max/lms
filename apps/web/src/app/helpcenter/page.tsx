import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy, PlayCircle, FileText, ListChecks, MessageSquare, Video, Award, GraduationCap, BookOpen, ClipboardCheck, BarChart3, Users, KanbanSquare, FileCheck2, Mail, Phone, Clock, Send, Ticket as TicketIcon, HelpCircle, Compass, type LucideIcon } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { PageHeader, LinkButton } from "@/components/ui/blocks";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { listTickets, TICKET_CATEGORIES } from "@/lib/support/tickets";
import { SubmitButton } from "../student/_components/submit-button";
import { TicketList, TicketTiles } from "./_components";
import { raiseTicket } from "./actions";

export const metadata: Metadata = { title: "Helpcenter and Support" };
export const dynamic = "force-dynamic";

type Step = { icon: LucideIcon; title: string; text: string; href: string };
/** What each role does in this LMS, as short picture cards. Nothing about admission: that happens elsewhere. */
const STEPS: Record<string, Step[]> = {
  student: [
    { icon: PlayCircle, title: "Watch", text: "Open a chapter and play the lecture", href: "/student/subjects" },
    { icon: FileText, title: "Read", text: "ELM opens inside the chapter", href: "/student/subjects" },
    { icon: ListChecks, title: "Quiz", text: "Pass it to open the next chapter", href: "/student/subjects" },
    { icon: MessageSquare, title: "Discuss", text: "Ask and answer in the forum", href: "/student/forums" },
    { icon: Video, title: "Live class", text: "Join opens 15 minutes before", href: "/student/classes" },
    { icon: ClipboardCheck, title: "Exams", text: "Register, then enter when enabled", href: "/student/exams" },
    { icon: Award, title: "Results", text: "Clear half the papers to move up", href: "/student/results" },
    { icon: GraduationCap, title: "Mentor", text: "Stuck? Send a message", href: "/student/mentor" },
  ],
  faculty: [
    { icon: KanbanSquare, title: "Tasks", text: "What is due, on hold and done", href: "/faculty/tasks" },
    { icon: BookOpen, title: "Content", text: "Add videos, ELM and live classes", href: "/faculty/subjects" },
    { icon: ListChecks, title: "Quizzes", text: "Chapter, video and term quizzes", href: "/faculty/quizzes" },
    { icon: FileCheck2, title: "Question papers", text: "Set, send for evaluation", href: "/faculty/question-papers" },
    { icon: MessageSquare, title: "Doubts", text: "Reply to learners privately", href: "/faculty/doubts" },
    { icon: Users, title: "Students", text: "Progress, contacts and risk", href: "/faculty/students" },
    { icon: BarChart3, title: "Analytics", text: "How each subject is going", href: "/faculty/analytics" },
    { icon: Video, title: "Classes", text: "Join and see recordings", href: "/faculty/sessions" },
  ],
  mentor: [
    { icon: Users, title: "Mentees", text: "Progress and risk of each learner", href: "/mentor/learners" },
    { icon: MessageSquare, title: "Messages", text: "Private chat with a mentee", href: "/mentor/messages" },
    { icon: Video, title: "Sessions", text: "Plan a group session", href: "/mentor/sessions" },
  ],
  helpdesk: [
    { icon: TicketIcon, title: "Queue", text: "Every open ticket, newest first", href: "/helpdesk" },
    { icon: MessageSquare, title: "Reply", text: "The learner gets an email", href: "/helpdesk" },
    { icon: ClipboardCheck, title: "Resolve", text: "Close it with your last reply", href: "/helpdesk" },
  ],
  admin: [
    { icon: TicketIcon, title: "Tickets", text: "Assign, reply and resolve", href: "/admin/support" },
    { icon: Users, title: "Students", text: "Records and progress", href: "/admin/students" },
    { icon: BarChart3, title: "Analytics", text: "Progress per programme", href: "/admin/analytics" },
  ],
};
const primaryRole = (roles: readonly string[]) => ["student", "faculty", "mentor", "helpdesk", "admin", "super_admin"].find((r) => roles.includes(r))?.replace("super_admin", "admin") ?? "student";

export default async function HelpcenterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const role = primaryRole(user.roles);
  const teamView = user.roles.some((r) => ["faculty", "mentor", "helpdesk", "admin", "super_admin"].includes(r));
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const tab = ["help", "new", "tickets", "team"].includes(s("tab")) ? s("tab") : "help";
  const status = s("status");
  const db = createAdminClient();
  const supabase = await createClient();

  const [{ data: hd }, { data: articles }, mine, team, { data: subjects }] = await Promise.all([
    db.from("platform_settings").select("value").eq("key", "helpdesk").maybeSingle(),
    tab === "help" ? db.from("help_articles").select("slug, title, body_md").eq("audience", role).not("title", "ilike", "%admission%").not("title", "ilike", "%apply%").order("order") : Promise.resolve({ data: [] as { slug: string; title: string; body_md: string }[] }),
    listTickets(user, "mine"),
    tab === "team" && teamView ? listTickets(user, "team") : Promise.resolve([]),
    tab === "new" && role === "student" ? supabase.from("subjects").select("id, code, name").order("code") : Promise.resolve({ data: [] as { id: string; code: string; name: string }[] }),
  ]);
  const { data: enr } = role === "student" && tab === "new" ? await supabase.from("enrolments").select("program_id").eq("student_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
  const { data: own } = enr ? await supabase.from("subjects").select("id").eq("program_id", enr.program_id) : { data: null };
  const ownIds = new Set((own ?? []).map((x) => x.id));
  const desk = { email: "odl-support@srisriuniversity.edu.in", hours: "Mon–Sat, 9:00–18:00 IST", ...((hd?.value ?? {}) as { email?: string; phone?: string; hours?: string }) };
  const tabs = [
    { key: "help", label: "How it works", icon: Compass },
    { key: "new", label: "Raise a ticket", icon: Send },
    { key: "tickets", label: `My tickets (${mine.length})`, icon: TicketIcon },
    ...(teamView ? [{ key: "team", label: role === "faculty" ? "My students' tickets" : role === "mentor" ? "My mentees' tickets" : "All tickets", icon: Users }] : []),
  ];

  return (
    <div>
      <PageHeader title="Helpcenter and Support" subtitle="Find your way, or ask us." icon={LifeBuoy} image="/brand/ssu-iconic-building-wide.webp"
        actions={role === "student" || role === "faculty" ? <LinkButton href={`/${role}/guide`} variant="gold" size="sm"><Compass /> LMS Guide</LinkButton> : undefined} />
      <nav className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-muted p-1" aria-label="Helpcenter sections">
        {tabs.map((t) => <Link key={t.key} href={`/helpcenter?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined} className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium", tab === t.key ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground")}><t.icon className="h-4 w-4" /> {t.label}</Link>)}
      </nav>

      {tab === "help" ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="help-steps">
            {(STEPS[role] ?? STEPS.student).map((x, i) => (
              <Link key={x.title} href={x.href} className="ssu-card group flex flex-col items-start gap-2 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl text-white" style={{ background: `var(--viz-${(i % 4) + 1})` }}><x.icon className="h-6 w-6" /></span>
                <span className="font-semibold">{x.title}</span><span className="text-xs text-muted-foreground">{x.text}</span>
              </Link>
            ))}
          </div>
          {(articles ?? []).length ? (
            <div className="mt-6 grid gap-2 md:grid-cols-2">
              {(articles ?? []).map((a) => <details key={a.slug} className="ssu-card p-3"><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><HelpCircle className="h-4 w-4 text-primary" /> {a.title}</summary><div className="mt-2 border-t pt-2 text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.body_md) }} /></details>)}
            </div>
          ) : null}
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[{ icon: Mail, v: desk.email, h: `mailto:${desk.email}` }, ...(desk.phone && !/X{3}/i.test(desk.phone) ? [{ icon: Phone, v: desk.phone, h: `tel:${desk.phone}` }] : []), { icon: Clock, v: desk.hours, h: null }].map((c) => (
              <div key={c.v} className="ssu-card flex items-center gap-3 p-3 text-sm"><c.icon className="h-5 w-5 shrink-0 text-primary" />{c.h ? <a href={c.h} className="truncate font-medium hover:underline">{c.v}</a> : <span className="font-medium">{c.v}</span>}</div>
            ))}
          </div>
        </>
      ) : tab === "new" ? (
        <form action={raiseTicket} className="ssu-card mx-auto max-w-2xl space-y-4 p-5">
          {s("error") ? <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{s("error")}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="What is it about?" required><Select name="category" defaultValue={s("category") || "technical"}>{TICKET_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
            {role === "student" ? <Field label="Subject" hint="Goes to that subject's teacher"><Select name="subject_id" defaultValue=""><option value="">Not about a subject</option>{(subjects ?? []).filter((x) => ownIds.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</Select></Field>
              : <Field label="Priority"><Select name="priority" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select></Field>}
          </div>
          <Field label="Title" required><Input name="subject" required minLength={4} maxLength={160} placeholder="e.g. Video not loading in Chapter 3" /></Field>
          <Field label="Details" required><Textarea name="body" required minLength={10} rows={5} placeholder="What happened, and on which page?" /></Field>
          <SubmitButton className="w-full"><Send /> Send ticket</SubmitButton>
          <p className="text-center text-xs text-muted-foreground">You get a ticket number by email.</p>
        </form>
      ) : tab === "tickets" ? (
        <TicketList tickets={status ? mine.filter((t) => t.status === status) : mine} empty="No tickets yet" />
      ) : (
        <><TicketTiles tickets={team} base="/helpcenter?tab=team" /><TicketList tickets={status ? team.filter((t) => t.status === status) : team} showRequester empty="No tickets here" /></>
      )}
    </div>
  );
}
