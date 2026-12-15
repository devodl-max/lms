import Image from "next/image";
import Link from "next/link";
import { ShieldCheck, Video, Users, PlayCircle, BookOpen, MessageSquare, ClipboardList, ArrowRight, Mail, Phone, MapPin, LifeBuoy, Map, BadgeCheck, Quote } from "lucide-react";
import { Logo, Tagline } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { createAdminClient } from "@/lib/supabase/server";
import { getBranding, BRAND_IMG, ADDRESS } from "@/lib/branding";
import { renderMarkdown } from "@/lib/markdown";
import { ADMISSIONS_ENABLED, applyHref } from "@/lib/features";

export const revalidate = 300;

type Program = { code: string; name: string; level: string; duration_semesters: number; description: string | null };

export default async function Landing() {
  const { tagline, founder, helpdesk } = await getBranding();
  let programs: Program[] = [];
  try {
    const { data } = await createAdminClient().from("programs").select("code,name,level,duration_semesters,description").eq("active", true).order("level", { ascending: false }).order("code");
    programs = data ?? [];
  } catch { /* DB not seeded yet: section shows guidance */ }
  const founderIntro = founder?.body_md?.split(/\n\s*\n/)[0] ?? "";

  const why = [
    { icon: PlayCircle, title: "Four-quadrant learning", text: "Video lectures, reading material, self-assessment and discussion in every subject." },
    { icon: Video, title: "Live classes", text: "Join on Microsoft Teams with one tap; recordings stay available." },
    { icon: Users, title: "A mentor for you", text: "Personal mentor, never more than 250 learners each." },
    { icon: ShieldCheck, title: "UGC-compliant degree", text: "Proctored exams and QR-verifiable certificates." },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b bg-cream/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Logo size={44} tagline={tagline} />
          <nav className="hidden items-center gap-6 text-sm font-medium lg:flex" aria-label="Main">
            <Link href="#programs" className="hover:text-primary">Programmes</Link>
            <Link href="#why" className="hover:text-primary">Why SSU Online</Link>
            <Link href="/about/founder" className="hover:text-primary">Our founder</Link>
            <Link href="/help" className="hover:text-primary">Help</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex"><Link href="/login">Student login</Link></Button>
            {applyHref() ? <Button asChild variant="gold" size="sm"><Link href={applyHref()!}>Apply now</Link></Button> : <Button asChild variant="gold" size="sm" className="sm:hidden"><Link href="/login">Sign in</Link></Button>}
          </div>
        </div>
      </header>

      {/* 1. Hero: iconic building + tagline + primary actions */}
      <section className="relative overflow-hidden ssu-gradient text-white">
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 md:grid-cols-[1.15fr_1fr] md:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/30"><ShieldCheck className="h-4 w-4 text-gold-light" /> UGC-entitled online degree programmes</span>
            <h1 className="mt-5 font-display text-4xl font-semibold leading-tight md:text-5xl">Earn a Sri Sri University degree, <span className="text-gold-light">online.</span></h1>
            <Tagline text={tagline} className="mt-4 block text-2xl text-gold-light md:text-3xl" />
            <p className="mt-4 max-w-lg text-white/85">Live classes, mentors who know you by name and secure online exams — from one simple portal.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              {applyHref() ? <Button asChild size="lg" variant="gold"><Link href={applyHref()!}>Apply now <ArrowRight /></Link></Button> : null}
              <Button asChild size="lg" variant={applyHref() ? "outline" : "gold"} className={applyHref() ? "border-white/50 bg-white/10 text-white hover:bg-white/20" : undefined}><Link href="/login">Student login <ArrowRight /></Link></Button>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-sm md:max-w-none">
            <div className="absolute -inset-6 rounded-full bg-gold/25 blur-3xl" />
            <div className="relative overflow-hidden rounded-3xl shadow-2xl ring-1 ring-white/30">
              <Image src={BRAND_IMG.building} alt="Sri Sri University's iconic stepped tower at dusk" width={724} height={1024} priority sizes="(max-width:768px) 90vw, 460px" className="h-[420px] w-full object-cover object-top md:h-[520px]" />
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-ink/80 to-transparent p-4 text-sm">Sri Sri University · Cuttack, Odisha</div>
            </div>
          </div>
        </div>
        <div className="ssu-gold-line" />
      </section>

      {/* 2. Programmes */}
      <section id="programs" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="font-display text-3xl font-semibold">Programmes offered</h2>
        <p className="mt-1 text-muted-foreground">{ADMISSIONS_ENABLED ? "Admissions open for the upcoming intake." : "Online degree programmes of the Centre for Distance & Online Education."}</p>
        {programs.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Programmes will appear here once the OL Cell publishes them.</p>
        ) : (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {programs.map((p) => (
              <Link key={p.code} href={applyHref(p.code) ?? "/login"} className="group overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="relative h-36 ssu-gradient">
                  <Image src={BRAND_IMG.buildingWide} alt="" fill sizes="(max-width:640px) 100vw, 33vw" className="decorative object-cover opacity-60 transition-transform group-hover:scale-105" />
                  <div className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-maroon">{p.level} · {p.duration_semesters} semesters</div>
                  <div className="absolute bottom-3 left-4 font-display text-3xl font-semibold text-white drop-shadow">Online {p.code}</div>
                </div>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0"><div className="font-semibold">{p.name}</div><div className="line-clamp-2 text-xs text-muted-foreground">{p.description ?? "UGC-entitled online degree"}</div></div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-maroon transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 3. Why SSU Online */}
      <section id="why" className="scroll-mt-20 bg-sand/60">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-display text-3xl font-semibold">Why SSU Online</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {why.map((w) => (
              <div key={w.title} className="ssu-card p-5">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><w.icon className="h-6 w-6" /></div>
                <div className="font-semibold">{w.title}</div>
                <div className="text-sm text-muted-foreground">{w.text}</div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-2 text-xs font-medium text-dusk">
            {[[BookOpen, "Video · Reading · Self-assessment · Discussion"], [ClipboardList, "Quizzes unlock the next chapter"], [MessageSquare, "Forums and faculty chat"], [BadgeCheck, "Verify certificates online"]].map(([I, t]) => {
              const Icon = I as typeof BookOpen;
              return <span key={t as string} className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 ring-1 ring-border"><Icon className="h-3.5 w-3.5" /> {t as string}</span>;
            })}
          </div>
        </div>
      </section>

      {/* 4. Our Founder */}
      <section id="founder" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-14">
        <div className="grid items-center gap-8 overflow-hidden rounded-3xl border bg-card shadow-sm md:grid-cols-2">
          <div className="relative h-64 md:h-full md:min-h-[340px]">
            <Image src={founder?.image ?? BRAND_IMG.founder} alt={founder?.name ?? "Gurudev Sri Sri Ravi Shankar"} fill sizes="(max-width:768px) 100vw, 50vw" className="object-cover object-top" />
          </div>
          <div className="p-6 md:p-8">
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-maroon">Our founder</div>
            <h2 className="mt-1 font-display text-3xl font-semibold">{founder?.name ?? "Gurudev Sri Sri Ravi Shankar"}</h2>
            {founderIntro ? <div className="mt-3 text-sm leading-relaxed text-muted-foreground" dangerouslySetInnerHTML={{ __html: renderMarkdown(founderIntro) }} /> : null}
            <p className="mt-3 flex items-start gap-2 text-sm"><Quote className="mt-0.5 h-4 w-4 shrink-0 text-gold" /> <span>His vision of uniting ancient wisdom and modern knowledge is the origin of our tagline, <Tagline text={tagline} className="whitespace-nowrap text-dusk" />.</span></p>
            <Button asChild variant="outline" className="mt-5"><Link href="/about/founder">Read about our founder <ArrowRight /></Link></Button>
          </div>
        </div>
      </section>

      {/* 5. Campus */}
      <section className="bg-sand/60">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-2">
          <div className="relative aspect-[731/419] overflow-hidden rounded-3xl shadow-lg">
            <Image src={BRAND_IMG.campus} alt="Sri Sri University campus front block" fill sizes="(max-width:768px) 100vw, 50vw" className="object-cover" />
          </div>
          <div>
            <h2 className="font-display text-3xl font-semibold">Our campus</h2>
            <p className="mt-2 text-muted-foreground">A green campus at Sri Sri Vihar, Cuttack. Online learners are welcome at convocation and campus events.</p>
            <Button asChild variant="outline" className="mt-5"><Link href="/about">About SSU Online <ArrowRight /></Link></Button>
          </div>
        </div>
      </section>

      {/* 6. Contact / Help */}
      <section id="contact" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="font-display text-3xl font-semibold">Contact &amp; help</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Mail, t: "Email", d: helpdesk.email ?? "odl-support@srisriuniversity.edu.in", href: `mailto:${helpdesk.email ?? "odl-support@srisriuniversity.edu.in"}` },
            { icon: Phone, t: "Helpdesk", d: helpdesk.phone ?? "Mon–Sat, 9:00–18:00 IST", href: helpdesk.phone ? `tel:${helpdesk.phone}` : undefined },
            { icon: LifeBuoy, t: "Help centre", d: "Study flow, rules and FAQs", href: "/help" },
            { icon: Map, t: "Site map", d: "Every page in one place", href: "/sitemap" },
          ].map((c) => {
            const body = (
              <div className="flex h-full items-start gap-3 rounded-2xl border bg-card p-4 transition hover:shadow-md">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-dusk/10 text-dusk"><c.icon className="h-5 w-5" /></div>
                <div className="min-w-0"><div className="font-semibold">{c.t}</div><div className="truncate text-sm text-muted-foreground">{c.d}</div></div>
              </div>
            );
            return c.href ? <Link key={c.t} href={c.href}>{body}</Link> : <div key={c.t}>{body}</div>;
          })}
        </div>
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4 text-maroon" /> {ADDRESS}</p>
      </section>

      <footer className="ssu-gradient text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 md:flex-row md:items-center">
          <Logo variant="light" size={48} tagline={tagline} />
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/85" aria-label="Footer">
            <Link href="/about">About</Link><Link href="/verify">Verify certificate</Link>{ADMISSIONS_ENABLED ? <Link href="/apply/status">Track application</Link> : <Link href="/login">Student login</Link>}<Link href="/privacy">Privacy</Link><Link href="/policies">Policies</Link><Link href="/status">Status</Link>
          </nav>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-white/70">© {new Date().getFullYear()} Sri Sri University · Centre for Distance &amp; Online Education</div>
      </footer>
    </div>
  );
}
