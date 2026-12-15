import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { Quote, ExternalLink, ArrowLeft } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Tagline } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getBranding, BRAND_IMG } from "@/lib/branding";
import { renderMarkdown } from "@/lib/markdown";

export const metadata: Metadata = { title: "Our Founder", description: "Gurudev Sri Sri Ravi Shankar, founder of The Art of Living and of Sri Sri University." };
export const revalidate = 300;

/** Founder page. Text and quote are edited in Admin → Settings → Content (platform_settings.content_founder). */
export default async function FounderPage() {
  const { tagline, founder } = await getBranding();
  const name = founder?.name ?? "Gurudev Sri Sri Ravi Shankar";
  const quote = founder?.quote?.trim();

  return (
    <PublicShell>
      <article className="mx-auto max-w-4xl">
        <Link href="/" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <div className="overflow-hidden rounded-3xl border bg-card shadow-sm">
          <div className="relative aspect-[609/327] w-full">
            <Image src={founder?.image ?? BRAND_IMG.founder} alt={`Portrait of ${name}`} fill priority sizes="(max-width:896px) 100vw, 896px" className="object-cover object-top" />
          </div>
          <div className="p-6 md:p-10">
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-maroon">{founder?.title ?? "Our Founder"}</div>
            <h1 className="mt-1 font-display text-3xl font-semibold md:text-4xl">{name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">Founder, The Art of Living · Founder, Sri Sri University</p>
            {founder?.body_md ? (
              <div className="prose-ssu mt-6 space-y-4 text-base leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdown(founder.body_md) }} />
            ) : (
              <p className="mt-6 text-muted-foreground">The founder introduction is being prepared by the university.</p>
            )}
            <blockquote className="mt-8 rounded-2xl border-l-4 border-gold bg-sand/60 p-5">
              <Quote className="mb-2 h-6 w-6 text-maroon" />
              <p className="font-display text-xl italic">{quote || "An approved quote from Gurudev will appear here."}</p>
              <footer className="mt-2 text-sm text-muted-foreground">— {name}</footer>
            </blockquote>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
              <Tagline text={tagline} className="text-xl text-dusk" />
              <Button asChild variant="outline"><a href={founder?.about_url ?? "https://srisriuniversity.edu.in/"} target="_blank" rel="noreferrer">University&apos;s official About page <ExternalLink /></a></Button>
            </div>
          </div>
        </div>
      </article>
    </PublicShell>
  );
}
