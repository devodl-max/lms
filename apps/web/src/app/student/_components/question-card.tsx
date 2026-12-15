"use client";
import * as React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Textarea, Input, Select } from "@/components/ui/input";
import type { ClientQuestion } from "../_lib/quiz";

/** Renders one quiz question (mcq / true_false / match / short / long) and reports the answer. */
export function QuestionCard({ q, index, value, onChange, disabled, result }: { q: ClientQuestion; index: number; value: unknown; onChange: (v: unknown) => void; disabled?: boolean; result?: boolean | null }) {
  const options = q.body.options ?? [];
  return (
    <div className={cn("rounded-2xl border bg-card p-4 shadow-sm", result === true && "border-green/50", result === false && "border-destructive/50")}>
      <div className="mb-3 flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{q.body.text}</p>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="rounded-full bg-muted px-2 py-0.5 uppercase tracking-wide">{q.type.replace("_", " ")}</span>
            <span>{q.marks} mark{q.marks === 1 ? "" : "s"}</span>
            <span className="capitalize">{q.difficulty}</span>
          </div>
        </div>
        {result === true ? <CheckCircle2 className="h-5 w-5 text-green" aria-label="Correct" /> : result === false ? <XCircle className="h-5 w-5 text-destructive" aria-label="Incorrect" /> : null}
      </div>
      {q.body.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.body.image_url} alt="" className="mb-3 max-h-64 rounded-lg object-contain" />
      ) : null}

      {q.type === "mcq" || q.type === "true_false" ? (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={`Question ${index + 1} options`}>
          {options.map((opt, i) => {
            // The answer is the option's key (e.g. "b", "true"), the same format the faculty editor stores.
            const selected = value !== null && value !== undefined && String(value).toLowerCase() === opt.key.toLowerCase();
            return (
              <button
                type="button"
                key={opt.key}
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => onChange(opt.key)}
                className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70", selected ? "border-primary bg-primary/10 font-semibold" : "hover:bg-muted")}
              >
                <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold", selected ? "border-primary bg-primary text-white" : "border-border")}>{String.fromCharCode(65 + i)}</span>
                <span>{opt.text}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {q.type === "match" ? (
        <div className="space-y-2">
          {(q.body.pairs ?? []).map((p, i) => {
            const cur = (value && typeof value === "object" ? (value as Record<string, string>) : {})[p.left] ?? "";
            return (
              <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
                <div className="rounded-lg bg-muted px-3 py-2">{p.left}</div>
                <span className="text-muted-foreground">→</span>
                <Select
                  aria-label={`Match for ${p.left}`}
                  disabled={disabled}
                  value={cur}
                  onChange={(e) => onChange({ ...(value && typeof value === "object" ? (value as Record<string, string>) : {}), [p.left]: e.target.value })}
                >
                  <option value="">Choose…</option>
                  {(q.rights ?? (q.body.pairs ?? []).map((x) => x.right)).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </Select>
              </div>
            );
          })}
        </div>
      ) : null}

      {q.type === "short" ? <Input aria-label="Your answer" disabled={disabled} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} placeholder="Type a short answer" maxLength={200} /> : null}
      {q.type === "long" || q.type === "file_upload" ? <Textarea aria-label="Your answer" disabled={disabled} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} placeholder="Write your answer" rows={5} /> : null}
    </div>
  );
}
