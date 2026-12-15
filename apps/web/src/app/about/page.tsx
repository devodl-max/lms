import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { Building2, ArrowRight, Mail, Phone, MapPin, GraduationCap, Globe2 } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Tagline } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getBranding, BRAND_IMG, ADDRESS } from "@/lib/branding";
import { applyHref } from "@/lib/features";

export const metadata: Metadata = { title: "About", description: "About Sri Sri University Online & Distance Learning." };
export const revalidate = 300;

/** About / contact page: campus image, founder link, contact details. */
export default async function AboutPage() {
  const { tagline, founder, helpdesk } = await getBranding();
  const email = helpdesk.email ?? "odl-support@srisriuniversity.edu.in";
  return (
    <PublicShell>
      <PublicHero title="About SSU Online" subtitle="The Centre for Distance & Online Education brings Sri Sri University programmes to learners across India." icon={Building2} />

      <div className="grid gap-6 md:grid-cols-2">
        <div className="relative aspect-[731/419] overflow-hidden rounded-3xl shadow">
          <Image src={BRAND_IMG.campus} alt="Sri Sri University campus front block" fill sizes="(max-width:768px) 100vw, 50vw" className="object-cover" priority />
        </div>
        <div className="flex flex-col justify-center">
          <Tagline text={tagline} className="text-2xl text-dusk" />
          <p className="mt-3 text-muted-foreground">Sri Sri University in Cuttack, Odisha combines modern disciplines with India&apos;s traditions of wisdom and well-being. SSU Online offers the same programmes with live classes, mentors and proctored exams.</p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="ssu-card flex items-center gap-2 p-3"><GraduationCap className="h-5 w-5 text-maroon" /> UGC-entitled degrees</div>
            <div className="ssu-card flex items-center gap-2 p-3"><Globe2 className="h-5 w-5 text-dusk" /> Learn from anywhere</div>
          </div>
        </div>
      </div>

      <Link href="/about/founder" className="group mt-8 grid items-center gap-4 overflow-hidden rounded-3xl border bg-card shadow-sm sm:grid-cols-[220px_1fr]">
        <div className="relative h-44 sm:h-full"><Image src={founder?.image ?? BRAND_IMG.founder} alt="" fill sizes="220px" className="object-cover object-top" /></div>
        <div className="p-5">
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-maroon">Our founder</div>
          <div className="font-display text-2xl font-semibold">{founder?.name ?? "Gurudev Sri Sri Ravi Shankar"}</div>
          <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary">Read more <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
        </div>
      </Link>

      <h2 className="mt-10 font-display text-2xl font-semibold">Contact</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <a href={`mailto:${email}`} className="ssu-card flex items-center gap-3 p-4"><Mail className="h-5 w-5 text-maroon" /><span className="truncate text-sm">{email}</span></a>
        <div className="ssu-card flex items-center gap-3 p-4"><Phone className="h-5 w-5 text-maroon" /><span className="text-sm">{helpdesk.phone ?? helpdesk.hours ?? "Mon–Sat, 9:00–18:00 IST"}</span></div>
        <div className="ssu-card flex items-center gap-3 p-4"><MapPin className="h-5 w-5 text-maroon" /><span className="text-sm">{ADDRESS}</span></div>
      </div>
      <div className="mt-6 flex gap-2">{applyHref() ? <Button asChild variant="gold"><Link href={applyHref()!}>Apply now</Link></Button> : <Button asChild variant="gold"><Link href="/login">Student login</Link></Button>}<Button asChild variant="outline"><Link href="/help">Help centre</Link></Button></div>
    </PublicShell>
  );
}
