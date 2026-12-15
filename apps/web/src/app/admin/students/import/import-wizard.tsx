"use client";
import * as React from "react";
import Link from "next/link";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Upload, CheckCircle2, XCircle, AlertTriangle, FileWarning, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Steps, Table, THead, TBody, TR, TH, TD, EmptyState, StatCard } from "@/components/ui/blocks";
import { Progress } from "@/components/ui/primitives";
import { Pill } from "../../_components/p1-ui";
import { importStudents } from "./actions";
import type { ImportRow, ImportRowResult } from "./schema";

type ProgramOpt = { code: string; name: string; batches: string[] };
type ParsedRow = { index: number; raw: Record<string, string>; row: ImportRow; errors: string[] };

const COLS = ["name", "email", "mobile", "program_code", "batch_label", "dob", "gender", "category", "fee_paid", "address", "password"] as const;
const REQUIRED = ["name", "email", "mobile", "program_code", "batch_label", "dob"] as const;

function normaliseDob(v: string): string {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const n = Number(s);
  if (Number.isFinite(n) && n > 20000 && n < 60000) { // Excel serial date
    const d = new Date(Math.round((n - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  return s;
}

function validate(rows: Record<string, string>[], programs: ProgramOpt[]): ParsedRow[] {
  const seenEmail = new Map<string, number>(), seenMobile = new Map<string, number>();
  return rows.map((raw, i) => {
    const get = (k: string) => String(raw[k] ?? "").trim();
    const row: ImportRow = { name: get("name"), email: get("email").toLowerCase(), mobile: get("mobile").replace(/[\s-]/g, ""), program_code: get("program_code").toUpperCase(), batch_label: get("batch_label"), dob: normaliseDob(get("dob")), gender: get("gender"), category: get("category"), fee_paid: get("fee_paid").toLowerCase() || "no", address: get("address"), password: get("password") };
    const errors: string[] = [];
    REQUIRED.forEach((k) => { if (!row[k]) errors.push(`${k} is required`); });
    if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) errors.push("invalid email");
    if (row.mobile && !/^\+?\d{10,13}$/.test(row.mobile)) errors.push("mobile must be 10–13 digits");
    if (row.dob && (!/^\d{4}-\d{2}-\d{2}$/.test(row.dob) || Number.isNaN(Date.parse(row.dob)))) errors.push("dob must be YYYY-MM-DD");
    const program = programs.find((p) => p.code.toUpperCase() === row.program_code);
    if (row.program_code && !program) errors.push(`unknown program ${row.program_code}`);
    if (program && row.batch_label && !program.batches.some((b) => b.toLowerCase() === row.batch_label.toLowerCase())) errors.push(`unknown batch ${row.batch_label} for ${program.code}`);
    if (row.email) { const prev = seenEmail.get(row.email); if (prev !== undefined) errors.push(`duplicate email of row ${prev + 1}`); else seenEmail.set(row.email, i); }
    if (row.mobile) { const prev = seenMobile.get(row.mobile); if (prev !== undefined) errors.push(`duplicate mobile of row ${prev + 1}`); else seenMobile.set(row.mobile, i); }
    return { index: i, raw, row, errors };
  });
}

function downloadBlob(name: string, content: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export function ImportWizard({ programs }: { programs: ProgramOpt[] }) {
  const [parsed, setParsed] = React.useState<ParsedRow[] | null>(null);
  const [fileName, setFileName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [results, setResults] = React.useState<ImportRowResult[] | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name); setResults(null);
    const lower = file.name.toLowerCase();
    try {
      let rows: Record<string, string>[] = [];
      if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
        const text = await file.text();
        const out = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_") });
        rows = out.data;
      } else {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
        const ws = wb.Sheets[wb.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { raw: false, defval: "" }).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim().toLowerCase().replace(/\s+/g, "_"), String(v ?? "")])));
      }
      if (!rows.length) { toast.error("No rows found"); return; }
      setParsed(validate(rows, programs));
    } catch (err) {
      toast.error(`Could not parse file: ${(err as Error).message}`);
    } finally {
      e.target.value = "";
    }
  }

  const valid = (parsed ?? []).filter((r) => r.errors.length === 0);
  const invalid = (parsed ?? []).filter((r) => r.errors.length > 0);

  async function runImport() {
    if (!valid.length) return;
    setBusy(true); setProgress(0);
    const all: ImportRowResult[] = [];
    try {
      const chunk = 10; // each row creates a login, enrolment, invoice, workspace account and welcome — keep requests short
      for (let i = 0; i < valid.length; i += chunk) {
        const slice = valid.slice(i, i + chunk).map((r) => ({ index: r.index, row: r.row }));
        const res = await importStudents({ rows: slice });
        if (!res.ok) { toast.error(res.error); slice.forEach((s) => all.push({ index: s.index, email: s.row.email, ok: false, error: res.error })); }
        else all.push(...(res.data?.results ?? []));
        setProgress(Math.round(Math.min(100, ((i + slice.length) / valid.length) * 100)));
      }
      setResults(all);
      const okN = all.filter((r) => r.ok).length;
      toast[okN === all.length ? "success" : "warning"](`${okN}/${all.length} students imported`);
    } finally {
      setBusy(false);
    }
  }

  function downloadErrors() {
    const header = [...COLS, "reason"];
    const lines: string[][] = [];
    invalid.forEach((r) => lines.push([...COLS.map((c) => r.row[c] ?? ""), r.errors.join("; ")]));
    (results ?? []).filter((r) => !r.ok).forEach((r) => { const p = parsed?.find((x) => x.index === r.index); if (p) lines.push([...COLS.map((c) => p.row[c] ?? ""), r.error ?? "failed"]); });
    if (!lines.length) { toast.info("No errors to download"); return; }
    const csv = Papa.unparse({ fields: header, data: lines });
    downloadBlob(`import-errors-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }

  const step = results ? 3 : parsed ? 1 : 0;
  const resultBy = new Map((results ?? []).map((r) => [r.index, r]));

  return (
    <div className="space-y-4">
      <Steps steps={["Download template", "Upload & validate", "Import", "Review"]} current={step} />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-base">1 · Template</CardTitle><CardDescription>Columns: {COLS.join(", ")}. Required: {REQUIRED.join(", ")}.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><a href="/api/admin/students/import/template?format=csv"><Download /> CSV template</a></Button>
            <Button asChild variant="outline" size="sm"><a href="/api/admin/students/import/template?format=xlsx"><FileSpreadsheet /> XLSX template</a></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">2 · Upload</CardTitle><CardDescription>CSV or XLSX, up to a few thousand rows. Parsed in your browser; nothing is written until you confirm.</CardDescription></CardHeader>
          <CardContent>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-3 text-sm hover:bg-muted/40">
              <Upload className="h-5 w-5 text-primary" />
              <span className="min-w-0 flex-1 truncate">{fileName || "Choose a .csv or .xlsx file"}</span>
              <input type="file" accept=".csv,.xlsx,.xls,.txt" className="sr-only" onChange={onFile} aria-label="Upload student file" />
            </label>
            <div className="mt-2 text-xs text-muted-foreground">Programs available: {programs.map((p) => `${p.code} (${p.batches.length} batch${p.batches.length === 1 ? "" : "es"})`).join(", ") || "none"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">3 · Import</CardTitle><CardDescription>Creates login (password from the optional password column, otherwise a set-password email), profile, enrolment ID, mentor, batch group and first invoice (paid when fee_paid=yes).</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            <Button variant="gold" onClick={runImport} disabled={!valid.length || busy || !!results} loading={busy}><Users /> Import {valid.length} valid row{valid.length === 1 ? "" : "s"}</Button>
            {busy ? <Progress value={progress} tone="gold" /> : null}
            <Button variant="outline" size="sm" onClick={downloadErrors} disabled={!parsed || (invalid.length === 0 && !(results ?? []).some((r) => !r.ok))}><FileWarning /> Download error file</Button>
          </CardContent>
        </Card>
      </div>

      {parsed ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="Rows" value={parsed.length} icon={Users} tone="muted" />
            <StatCard label="Valid" value={valid.length} icon={CheckCircle2} tone="green" />
            <StatCard label="Invalid" value={invalid.length} icon={XCircle} tone={invalid.length ? "maroon" : "muted"} />
          </div>
          {results ? (
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="Imported" value={results.filter((r) => r.ok).length} icon={CheckCircle2} tone="green" />
              <StatCard label="Failed on server" value={results.filter((r) => !r.ok).length} icon={AlertTriangle} tone="gold" />
            </div>
          ) : null}
          <Table>
            <THead><TR><TH>#</TH><TH>Name</TH><TH>Email</TH><TH>Mobile</TH><TH>Program</TH><TH>Batch</TH><TH>DOB</TH><TH>Fee</TH><TH>Validation</TH>{results ? <TH>Result</TH> : null}</TR></THead>
            <TBody>
              {parsed.map((r) => {
                const res = resultBy.get(r.index);
                return (
                  <TR key={r.index} className={r.errors.length ? "bg-destructive/5" : undefined}>
                    <TD className="text-xs text-muted-foreground">{r.index + 1}</TD>
                    <TD className="font-medium">{r.row.name || <span className="text-destructive">—</span>}</TD>
                    <TD className="text-xs">{r.row.email}</TD>
                    <TD className="text-xs">{r.row.mobile}</TD>
                    <TD className="font-semibold">{r.row.program_code}</TD>
                    <TD className="text-xs">{r.row.batch_label}</TD>
                    <TD className="text-xs">{r.row.dob}</TD>
                    <TD>{["yes", "y", "true", "1", "paid"].includes(r.row.fee_paid) ? <Pill tone="green">paid</Pill> : <Pill tone="gold">due</Pill>}</TD>
                    <TD>{r.errors.length ? <ul className="text-xs text-destructive">{r.errors.map((e, i) => <li key={i}>{e}</li>)}</ul> : <Pill tone="green" icon={CheckCircle2}>valid</Pill>}</TD>
                    {results ? <TD>{!res ? <span className="text-xs text-muted-foreground">skipped</span> : res.ok ? <Link href={`/admin/students?q=${encodeURIComponent(res.enrolment_id ?? "")}`} className="font-mono text-xs text-green hover:underline">{res.enrolment_id}</Link> : <span className="text-xs text-destructive">{res.error}</span>}</TD> : null}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </>
      ) : (
        <EmptyState icon={Upload} title="No file loaded" description="Download the template, fill it in and upload it to preview validation before importing." />
      )}
    </div>
  );
}
