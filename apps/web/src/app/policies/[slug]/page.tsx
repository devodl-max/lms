import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FileText, ArrowLeft, Printer } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { getPolicyDoc } from "@/lib/apply";
import { renderMarkdown } from "@/lib/markdown";
import { fmtDate } from "@/lib/utils";

export const revalidate = 600;

export async function generateMetadata({ params }: PageProps<"/policies/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const doc = await getPolicyDoc(slug);
  return { title: doc?.title ?? "Document" };
}

export default async function PolicyPage({ params }: PageProps<"/policies/[slug]">) {
  const { slug } = await params;
  if (!/^[a-z0-9-]+$/.test(slug)) notFound();
  const doc = await getPolicyDoc(slug);
  if (!doc) notFound();
  return (
    <PublicShell>
      <PublicHero title={doc.title} subtitle={`Version ${doc.version}${doc.effective_from ? ` · effective ${fmtDate(doc.effective_from)}` : ""}`} icon={FileText}>
        <Button asChild variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20"><Link href="/policies"><ArrowLeft /> All documents</Link></Button>
      </PublicHero>
      <article className="rounded-2xl border bg-card p-6 text-sm md:p-8 print:border-0" dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body_md) }} />
      <p className="mt-4 flex items-center gap-1 text-xs text-muted-foreground print:hidden"><Printer className="h-3.5 w-3.5" /> Use your browser&apos;s print function to save this document as PDF.</p>
    </PublicShell>
  );
}
