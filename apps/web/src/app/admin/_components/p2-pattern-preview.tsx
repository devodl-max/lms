"use client";
import * as React from "react";
import { Input, Field } from "@/components/ui/input";

/** Mirrors lms.next_enrolment_id(): {PROGRAM}, {YEAR}, {SEQ:n} zero-padded. */
function render(pattern: string, program: string, year: number, seq: number) {
  return pattern
    .replaceAll("{PROGRAM}", program)
    .replaceAll("{YEAR}", String(year))
    .replace(/\{SEQ:(\d+)\}/g, (_, n: string) => String(seq).padStart(Number(n), "0"));
}

/** Enrolment-ID pattern input with live examples (rendered inside the settings ActionForm). */
export function PatternPreview({ initial }: { initial: string }) {
  const [pattern, setPattern] = React.useState(initial);
  const valid = /\{SEQ:\d\}/.test(pattern);
  const year = new Date().getFullYear();
  return (
    <div className="space-y-3">
      <Field label="Pattern" required error={valid ? undefined : "Must contain {SEQ:n}, e.g. {SEQ:4}"}>
        <Input name="pattern" value={pattern} onChange={(e) => setPattern(e.target.value)} maxLength={60} className="font-mono" required />
      </Field>
      <div className="rounded-xl bg-sand/60 p-3">
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</div>
        <ul className="space-y-0.5 font-mono text-sm">
          {[["MBA", 1], ["MBA", 2], ["MCA", 37]].map(([p, s]) => <li key={`${p}${s}`}>{valid ? render(pattern, p as string, year, s as number) : "—"}</li>)}
        </ul>
      </div>
    </div>
  );
}
