import type { Metadata } from "next";
import { Globe, Server, Database, HardDrive, Video, ShieldCheck, MapPin } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { createAdminClient } from "@/lib/supabase/server";
import { getPolicyDoc } from "@/lib/apply";
import { renderMarkdown } from "@/lib/markdown";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Server location & data residency" };
export const revalidate = 600;

const DEFAULTS: Record<string, string> = {
  provider: "Supabase on Amazon Web Services",
  region: "ap-south-1",
  city: "Mumbai, Maharashtra, India",
  database: "PostgreSQL 15 (managed), encrypted at rest (AES-256) and in transit (TLS 1.2+)",
  storage: "Supabase Storage (S3, same region) — private buckets, signed URLs",
  video: "Primary: Bunny Stream / Cloudflare Stream (Indian PoPs) · Backup: YouTube unlisted",
  backups: "Daily snapshots + point-in-time recovery, retained 30 days, replicated across AZs in Mumbai",
  frontend: "Vercel (Next.js), edge cached static assets; data never leaves the database region",
};
const ICONS = { provider: Server, region: Globe, city: MapPin, database: Database, storage: HardDrive, video: Video, backups: ShieldCheck, frontend: Globe } as const;

export default async function ServerLocationPage() {
  let settings: Record<string, string> = {};
  try {
    const { data } = await createAdminClient().from("platform_settings").select("value").eq("key", "server_location").maybeSingle();
    if (data?.value && typeof data.value === "object" && !Array.isArray(data.value)) settings = Object.fromEntries(Object.entries(data.value as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  } catch {
    /* unseeded */
  }
  const facts = { ...DEFAULTS, ...settings };
  const doc = await getPolicyDoc("server-location-statement");
  return (
    <PublicShell>
      <PublicHero title="Server location & data residency" subtitle="Where the platform runs and where your data lives — all within India." icon={Globe} />
      <div className="mb-6 overflow-hidden rounded-2xl border bg-card">
        <div className="grid gap-0 md:grid-cols-[1fr_1fr]">
          <div className="relative flex min-h-56 items-center justify-center ssu-gradient p-8 text-white">
            <div className="absolute inset-0 ssu-pattern opacity-60" />
            <div className="relative text-center">
              <MapPin className="mx-auto h-12 w-12 text-gold-light" />
              <div className="mt-2 font-display text-3xl font-semibold">{facts.city}</div>
              <div className="text-sm text-white/80">{facts.provider} · region <span className="font-mono">{facts.region}</span></div>
              <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs"><ShieldCheck className="h-4 w-4 text-gold-light" /> Student data is stored and processed in India</div>
            </div>
          </div>
          <ul className="divide-y">
            {(Object.keys(ICONS) as (keyof typeof ICONS)[]).filter((k) => facts[k]).map((k) => {
              const Icon = ICONS[k];
              return (
                <li key={k} className="flex items-start gap-3 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" /></div>
                  <div><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titleCase(k)}</div><div className="text-sm">{facts[k]}</div></div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {doc ? <article className="rounded-2xl border bg-card p-6 text-sm md:p-8" dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body_md) }} /> : null}
    </PublicShell>
  );
}
