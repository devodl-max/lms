import Link from "next/link";
import type { Metadata } from "next";
import { ShieldCheck, Download, FileSignature, Globe, Clock } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { EmptyState } from "@/components/ui/blocks";
import { getPolicyDoc, CONSENT_VERSION } from "@/lib/apply";
import { renderMarkdown } from "@/lib/markdown";
import { fmtDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Privacy policy" };
export const revalidate = 600;

export default async function PrivacyPage() {
  const doc = await getPolicyDoc("privacy-policy");
  const facts = [
    { icon: Globe, t: "Data stays in India", d: "AWS Mumbai (ap-south-1)", href: "/server-location" },
    { icon: FileSignature, t: `Consent v${doc?.version ?? CONSENT_VERSION}`, d: "Captured with version & time", href: "/policies/student-consent-text" },
    { icon: Clock, t: "Exam data kept 5 years", d: "Proctoring retention", href: "/policies/data-retention-policy" },
    { icon: Download, t: "Download my data", d: "JSON export, any time", href: "/api/me/export" },
  ];
  return (
    <PublicShell>
      <PublicHero title="Privacy policy" subtitle={doc ? `Version ${doc.version}${doc.effective_from ? ` · effective ${fmtDate(doc.effective_from)}` : ""}` : undefined} icon={ShieldCheck} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {facts.map((f) => (
          <Link key={f.t} href={f.href} className="rounded-2xl border bg-card p-4 shadow-sm hover:shadow-md"><f.icon className="h-6 w-6 text-primary" /><div className="mt-2 text-sm font-semibold">{f.t}</div><div className="text-xs text-muted-foreground">{f.d}</div></Link>
        ))}
      </div>
      {doc ? (
        <article className="rounded-2xl border bg-card p-6 text-sm md:p-8" dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body_md) }} />
      ) : (
        <EmptyState icon={ShieldCheck} title="Privacy policy not published yet" description="Admins publish it under Admin → Compliance (slug: privacy-policy)." />
      )}
    </PublicShell>
  );
}
