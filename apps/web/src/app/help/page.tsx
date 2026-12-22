import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LifeBuoy, LogIn, KeyRound, Mail, Clock, Map } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { StudyFlow } from "@/components/study-flow";
import { getBranding } from "@/lib/branding";
import { getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Help" };
export const dynamic = "force-dynamic";

/** Public help for people who are not signed in. Signed-in users go to their own Helpcenter and Support. */
export default async function HelpPage() {
  if (await getSessionUser()) redirect("/helpcenter");
  const { helpdesk } = await getBranding();
  const email = helpdesk.email ?? "odl-support@srisriuniversity.edu.in";
  const cards = [
    { icon: LogIn, title: "Sign in", text: "Use the login ID and password sent to you", href: "/login" },
    { icon: KeyRound, title: "Forgot password", text: "Get a reset link by email", href: "/forgot-password" },
    { icon: Mail, title: "Write to us", text: email, href: `mailto:${email}` },
  ];
  return (
    <PublicShell wide>
      <PublicHero image="/brand/ssu-campus.webp" title="Help" subtitle="Sign in to see your guide, raise a ticket and follow it." icon={LifeBuoy} />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.title} href={c.href} className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><c.icon className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block font-semibold">{c.title}</span><span className="block truncate text-xs text-muted-foreground">{c.text}</span></span>
          </Link>
        ))}
      </div>
      <section id="study-flow"><h2 className="mb-3 font-display text-2xl font-semibold">How learning works here</h2><StudyFlow /></section>
      <p className="mt-8 flex flex-wrap items-center gap-4 text-sm text-muted-foreground"><span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {helpdesk.hours ?? "Mon–Sat, 9:00–18:00 IST"}</span><Link href="/sitemap" className="inline-flex items-center gap-1 text-primary underline"><Map className="h-4 w-4" /> Site map</Link></p>
    </PublicShell>
  );
}
