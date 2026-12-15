"use client";
import * as React from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ActionResult } from "./types";

export type RunFn = <T>(fn: () => Promise<ActionResult<T>>, onOk?: (r: Extract<ActionResult<T>, { ok: true }>) => void) => void;

export function StepTitle({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
      <div><h2 tabIndex={-1} className="font-display text-xl font-semibold outline-none">{title}</h2>{hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}</div>
    </div>
  );
}

export function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-6 border-b pb-2 first:mt-0">
      <h3 className="text-sm font-bold uppercase tracking-wide text-maroon">{children}</h3>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function NavRow({ onBack, next, nextLabel = "Continue", pending, disabled }: { onBack?: () => void; next?: () => void; nextLabel?: string; pending?: boolean; disabled?: boolean }) {
  return (
    <div className="mt-6 flex items-center justify-between gap-2 border-t pt-4">
      {onBack ? <Button type="button" variant="outline" onClick={onBack}><ArrowLeft /> Back</Button> : <span />}
      {next ? <Button type="button" onClick={next} loading={pending} disabled={disabled}>{nextLabel} <ArrowRight /></Button> : null}
    </div>
  );
}

export const Verified = ({ at }: { at: string | null | boolean }) =>
  at ? <span className="inline-flex items-center gap-1 rounded-full bg-green/10 px-2 py-0.5 text-xs font-semibold text-green"><CheckCircle2 className="h-3.5 w-3.5" /> Verified</span> : <span className="rounded-full bg-gold/20 px-2 py-0.5 text-xs font-semibold text-ink">Not verified</span>;

export function CheckRow({ checked, onChange, label, children, className }: { checked: boolean; onChange: (v: boolean) => void; label: string; children?: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm", className)}>
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" aria-label={label} />
      <span>{children ?? label}</span>
    </label>
  );
}

/** Read-only value that came from DigiLocker. */
export function LockedValue({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-green/30 bg-green/5 px-3 py-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{label}</span><span className="font-semibold text-green">from Aadhaar</span></div>
      <div className="mt-0.5 font-semibold">{value || "—"}</div>
    </div>
  );
}
