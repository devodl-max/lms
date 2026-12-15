import Link from "next/link";
import { ShieldCheck, CheckCircle2, Plug, FileText, Star, ExternalLink, Download } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { PageHeader, StatCard, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import matrix from "@/lib/compliance-matrix.json";
import { ComplianceTabs } from "./tabs";

type Item = { section: string; item: string; status: "Built" | "Integrated-stub" | "Policy-doc"; where: string; mustComply?: boolean; note?: string; evidence?: string; v2?: string; v3?: string };
const items = matrix.items as Item[];
const sections = matrix.sections as Record<string, string>;

const STATUS_STYLE: Record<Item["status"], string> = {
  Built: "bg-green/10 text-green border-green/30",
  "Integrated-stub": "bg-gold/15 text-ink border-gold/40",
  "Policy-doc": "bg-primary/10 text-primary border-primary/30",
};

/** Turns the "where" text into links: /routes become app links (dynamic segments shown as text). */
function WhereLinks({ text }: { text: string }) {
  const parts = text.split(/(\/[a-z][\w\-/.[\]]*)/g);
  return (
    <span>
      {parts.map((p, i) => {
        if (!p.startsWith("/") || p.startsWith("/api") || p.includes("[") || p.includes("...")) return <span key={i}>{p}</span>;
        return <Link key={i} href={p} className="font-medium text-primary underline-offset-2 hover:underline">{p}</Link>;
      })}
    </span>
  );
}

/** Live UGC (Annexure IX) checklist: every item with status and the screen or document that satisfies it. */
export default async function CompliancePage({ searchParams }: PageProps<"/admin/compliance">) {
  await requireRole(["admin", "super_admin"]);
  const sp = await searchParams;
  const section = typeof sp.section === "string" && sections[sp.section] ? sp.section : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const rows = items.filter((i) => (!section || i.section === section) && (!status || i.status === status));
  const count = (s: Item["status"]) => items.filter((i) => i.status === s).length;
  const must = items.filter((i) => i.mustComply);

  return (
    <div>
      <PageHeader title="UGC compliance" subtitle="Non-SWAYAM online learning platform checklist — every item mapped to a working screen or published policy." icon={ShieldCheck} image="/brand/ssu-iconic-building-wide.webp"
        actions={<Button asChild variant="gold" size="sm"><Link href="/policies"><ExternalLink /> Public policy pages</Link></Button>} />
      <ComplianceTabs active="/admin/compliance" />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Checklist items" value={items.length} icon={ShieldCheck} />
        <StatCard label="Built" value={count("Built")} icon={CheckCircle2} tone="green" href="/admin/compliance?status=Built" />
        <StatCard label="Integrated (adapter)" value={count("Integrated-stub")} icon={Plug} tone="gold" href="/admin/compliance?status=Integrated-stub" />
        <StatCard label="Policy documents" value={count("Policy-doc")} icon={FileText} tone="maroon" href="/admin/compliance?status=Policy-doc" />
      </div>

      <Card className="mb-6 border-gold/50">
        <CardHeader><CardTitle className="flex items-center gap-2"><Star className="h-5 w-5 fill-gold text-gold" /> Inspection must-comply items</CardTitle><CardDescription>Demo these first — each links to the exact screen.</CardDescription></CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {must.map((m) => (
            <div key={m.item} className="flex items-start gap-2 rounded-xl border bg-card p-3">
              <CheckCircle2 className={cn("mt-0.5 h-5 w-5 shrink-0", m.status === "Built" ? "text-green" : "text-gold")} />
              <div className="min-w-0 text-sm"><div className="font-semibold">{m.item}</div><div className="text-xs text-muted-foreground"><WhereLinks text={m.where} /></div></div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <Link href="/admin/compliance" className={cn("rounded-full border px-3 py-1 text-xs font-semibold", !section && !status ? "bg-primary text-white" : "bg-card hover:bg-muted")}>All</Link>
        {Object.entries(sections).map(([code, title]) => (
          <Link key={code} href={`/admin/compliance?section=${code}`} title={title} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", section === code ? "bg-primary text-white" : "bg-card hover:bg-muted")}>{code}</Link>
        ))}
        <span className="ml-auto text-xs text-muted-foreground"><Download className="mr-1 inline h-3.5 w-3.5" />Markdown copy: docs/COMPLIANCE_MATRIX.md</span>
      </div>

      <Table>
        <THead><TR><TH className="w-16">Sec.</TH><TH>Checklist item</TH><TH className="w-36">Status</TH><TH>Where</TH></TR></THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.section + r.item}>
              <TD><span className="font-mono text-xs font-bold text-maroon" title={sections[r.section]}>{r.section}</span></TD>
              <TD className="font-medium">{r.item}{r.mustComply ? <Star className="ml-1 inline h-3.5 w-3.5 fill-gold text-gold" /> : null}</TD>
              <TD><span className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLE[r.status])}>{r.status}</span></TD>
              <TD className="text-xs text-muted-foreground"><WhereLinks text={r.where} />{r.note ? <div className="italic">{r.note}</div> : null}{r.v2 ? <div className="mt-1 text-foreground"><b>v2:</b> {r.v2}</div> : null}{r.v3 ? <div className="mt-1 text-foreground"><b>v3:</b> {r.v3}</div> : null}{r.evidence ? <div className="mt-1 font-mono text-[10px]" title="Automated test proving this item">✓ {r.evidence.split("tests/e2e/").join("")}</div> : null}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
