import Link from "next/link";
import type { Metadata } from "next";
import { FileText, ShieldCheck, ArrowRight } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { EmptyState } from "@/components/ui/blocks";
import { createAdminClient } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Compliance documents" };
export const revalidate = 600;

type Doc = { slug: string; title: string; section: string; version: string; effective_from: string | null };

const SECTION_NAMES: Record<string, string> = { A1: "User management", E: "Security & privacy", G: "Storage & reliability", R: "Scalability", V: "Organisational setup", W: "Quality assurance", U: "Faculty training", L: "Communities", general: "General" };

export default async function PoliciesPage() {
  let docs: Doc[] = [];
  try {
    const { data } = await createAdminClient().from("compliance_documents").select("slug, title, checklist_section, version, effective_from").not("slug", "is", null).order("checklist_section").order("title");
    docs = (data ?? []).map((d) => ({ slug: d.slug!, title: d.title, section: d.checklist_section, version: d.version, effective_from: d.effective_from }));
  } catch {
    /* fall through */
  }
  const sections = [...new Set(docs.map((d) => d.section))];
  return (
    <PublicShell>
      <PublicHero title="Compliance documents" subtitle="Published policies and statements that satisfy UGC checklist items marked (policy)." icon={ShieldCheck} />
      {docs.length === 0 ? (
        <EmptyState icon={FileText} title="No documents published yet" description="Admins publish them under Admin → Compliance." />
      ) : (
        <div className="space-y-8">
          {sections.map((s) => (
            <section key={s}>
              <h2 className="mb-3 font-display text-xl font-semibold"><span className="mr-2 rounded-md bg-primary/10 px-2 py-0.5 font-mono text-sm text-primary">{s}</span>{SECTION_NAMES[s] ?? "UGC checklist"}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {docs.filter((d) => d.section === s).map((d) => (
                  <Link key={d.slug} href={`/policies/${d.slug}`} className="group flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-maroon"><FileText className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1"><div className="truncate font-semibold">{d.title}</div><div className="text-xs text-muted-foreground">v{d.version}{d.effective_from ? ` · ${fmtDate(d.effective_from)}` : ""}</div></div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </PublicShell>
  );
}
