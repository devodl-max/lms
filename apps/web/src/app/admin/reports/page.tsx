import Link from "next/link";
import { BarChart3, FileSpreadsheet, FileText, FileDown, Users, Wallet, ShieldCheck, GraduationCap } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Select, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { REPORTS, REPORT_KEYS, isReportKey, type ReportFilters } from "@/lib/reports";
import { adminCtx, spStr } from "../_components/p2-lib";
import { FilterBar } from "../_components/p2-client";
import { SimpleBars } from "../_components/p2-charts";

const GROUP_ICON = { academic: GraduationCap, finance: Wallet, people: Users, compliance: ShieldCheck } as const;

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const key = spStr(sp, "report");
  const f: ReportFilters = { program: spStr(sp, "program") || undefined, batch: spStr(sp, "batch") || undefined, from: spStr(sp, "from") || undefined, to: spStr(sp, "to") || undefined };
  const [{ data: programs }, { data: batches }] = await Promise.all([
    admin.from("programs").select("id, code").order("code"),
    f.program ? admin.from("batches").select("id, intake_label").eq("program_id", f.program).order("start_date", { ascending: false }) : Promise.resolve({ data: [] as { id: string; intake_label: string }[] }),
  ]);
  const def = isReportKey(key) ? REPORTS[key] : null;
  const result = def ? await def.run(admin, f) : null;
  const qs = new URLSearchParams(Object.entries({ report: key, ...f }).filter(([, v]) => !!v) as [string, string][]).toString();
  const dl = (format: string) => `/api/admin/reports?${qs}&format=${format}`;

  return (
    <div>
      <PageHeader title="Reports & Exports" subtitle="Everything a UGC-DEB / NIRF return needs: pick a report, filter, preview, and download CSV / XLSX / PDF." icon={BarChart3} />
      <FilterBar>
        <input type="hidden" name="report" value={key} />
        <div className="space-y-1"><Label htmlFor="rp">Program</Label><Select id="rp" name="program" defaultValue={f.program ?? ""} className="w-36"><option value="">All</option>{(programs ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</Select></div>
        <div className="space-y-1"><Label htmlFor="rb">Batch</Label><Select id="rb" name="batch" defaultValue={f.batch ?? ""} className="w-40" disabled={!f.program}><option value="">All</option>{(batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.intake_label}</option>)}</Select></div>
        <div className="space-y-1"><Label htmlFor="rf">From</Label><Input id="rf" type="date" name="from" defaultValue={f.from ?? ""} className="w-40" /></div>
        <div className="space-y-1"><Label htmlFor="rt">To</Label><Input id="rt" type="date" name="to" defaultValue={f.to ?? ""} className="w-40" /></div>
      </FilterBar>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_KEYS.map((k) => {
          const d = REPORTS[k]; const Icon = GROUP_ICON[d.group]; const active = k === key;
          const href = `/admin/reports?${new URLSearchParams(Object.entries({ report: k, ...f }).filter(([, v]) => !!v) as [string, string][]).toString()}`;
          return (
            <div key={k} className={cn("group rounded-2xl border bg-card p-4 transition-all hover:-translate-y-0.5 hover:shadow-md", active && "border-primary ring-2 ring-primary/20")}>
              <Link href={href} className="block focus-visible:outline-none">
                <div className="flex items-start justify-between"><div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", active ? "bg-primary text-white" : "bg-primary/10 text-primary")}><Icon className="h-5 w-5" /></div>{d.hasChart ? <Badge variant="gold">chart</Badge> : null}</div>
                <div className="mt-3 font-semibold">{d.label}</div>
                <div className="text-xs text-muted-foreground">{d.description}</div>
              </Link>
              <div className="mt-3 flex gap-1 text-[11px]">
                {([["csv", FileText], ["xlsx", FileSpreadsheet], ["pdf", FileDown]] as const).map(([fmt, FI]) => <a key={fmt} href={`/api/admin/reports?report=${k}&format=${fmt}${f.program ? `&program=${f.program}` : ""}${f.batch ? `&batch=${f.batch}` : ""}${f.from ? `&from=${f.from}` : ""}${f.to ? `&to=${f.to}` : ""}`} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted"><FI className="h-3 w-3" />{fmt.toUpperCase()}</a>)}
              </div>
            </div>
          );
        })}
      </div>
      {!def || !result ? <EmptyState icon={BarChart3} title="Pick a report" description="Select a tile to preview the first 50 rows and download the full export." /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className={def.hasChart && result.chart?.length ? "lg:col-span-2" : "lg:col-span-3"}>
            <Section title={`${def.label} — preview`} description={`${result.rows.length} row(s) in total; first 50 shown.`} actions={<div className="flex gap-1"><Button asChild size="sm" variant="outline"><a href={dl("csv")}><FileText /> CSV</a></Button><Button asChild size="sm" variant="outline"><a href={dl("xlsx")}><FileSpreadsheet /> XLSX</a></Button><Button asChild size="sm" variant="outline"><a href={dl("pdf")}><FileDown /> PDF</a></Button></div>}>
              {!result.rows.length ? <EmptyState icon={BarChart3} title="No data for these filters" /> : (
                <Table>
                  <THead><TR>{result.columns.map((c) => <TH key={c}>{c.replace(/_/g, " ")}</TH>)}</TR></THead>
                  <TBody>{result.rows.slice(0, 50).map((r, i) => <TR key={i}>{result.columns.map((c) => <TD key={c} className="max-w-[16rem] truncate text-xs">{r[c] == null ? "" : typeof r[c] === "boolean" ? (r[c] ? "yes" : "no") : String(r[c])}</TD>)}</TR>)}</TBody>
                </Table>
              )}
            </Section>
          </div>
          {def.hasChart && result.chart?.length ? (
            <Card><CardHeader><CardTitle>{def.label}</CardTitle><CardDescription>Distribution for the current filters</CardDescription></CardHeader><CardContent><SimpleBars data={result.chart.slice(0, 24)} height={280} /></CardContent></Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
