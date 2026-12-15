"use client";
import * as React from "react";
import { toast } from "sonner";
import { Fingerprint, ShieldCheck, Send, Lock, FlaskConical, MapPin, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { fmtDate } from "@/lib/utils";
import { INDIAN_STATES, demoAbcId, formatAbcId } from "@/lib/apply-catalog";
import * as actions from "./actions";
import { NavRow, StepTitle, type RunFn } from "./ui";
import type { DraftState } from "./types";

const SAMPLE = { name: "Ananya Mohanty", dob: "1999-08-14", gender: "female" as const, careOf: "D/O Prakash Mohanty", address: { line1: "Plot 42, Sector 6, CDA", line2: "Near Markat Nagar", city: "Cuttack", state: "Odisha", pincode: "753014" } };

/** Step 2 — Aadhaar eKYC through DigiLocker. Mandatory: personal details are fetched from it and locked. */
export function StepKyc({ draft, mode, pending, run, onNext, onBack }: { draft: DraftState; mode: "mock" | "digilocker"; pending: boolean; run: RunFn; onNext: () => void; onBack: () => void }) {
  const [mobile, setMobile] = React.useState(draft.mobile ?? "");
  const [ref, setRef] = React.useState<string | null>(null);
  const [otp, setOtp] = React.useState("");
  const [sim, setSim] = React.useState({ ...SAMPLE, abcId: demoAbcId(draft.tracking_id) });
  const setS = (k: string, v: string) => setSim((s) => (k.startsWith("address.") ? { ...s, address: { ...s.address, [k.slice(8)]: v } } : { ...s, [k]: v }));
  const k = draft.kyc;

  const start = () =>
    run(() => actions.startKyc(draft.tracking_id, mobile, mode === "mock" ? sim : undefined), (r) => {
      if (r.data?.redirectUrl) { window.location.href = r.data.redirectUrl; return; }
      setRef(r.data?.verificationRef ?? null);
      toast.success(mode === "mock" ? "DigiLocker OTP sent (test mode: 123456)" : "OTP sent to your Aadhaar-linked mobile");
    });

  return (
    <div>
      <StepTitle icon={Fingerprint} title="Aadhaar verification through DigiLocker" hint="Mandatory. Your name, date of birth, gender and address are fetched from your eAadhaar in DigiLocker." />

      {draft.aadhaar_verified ? (
        <div className="rounded-2xl border border-green/40 bg-green/5 p-5">
          <div className="flex items-center gap-3 text-green"><ShieldCheck className="h-8 w-8" /><div><div className="font-semibold">Aadhaar verified through DigiLocker</div><div className="text-xs text-muted-foreground">{k ? `on ${fmtDate(k.verified_at)} · ` : ""}We stored only a verification token — never your Aadhaar number.</div></div></div>
          {k ? (
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">Name (as on Aadhaar)</dt><dd className="font-semibold" data-testid="kyc-name">{k.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Date of birth</dt><dd className="font-semibold">{fmtDate(k.dob)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Gender</dt><dd className="font-semibold capitalize">{k.gender}</dd></div>
              {k.care_of ? <div><dt className="text-xs text-muted-foreground">Care of</dt><dd className="font-semibold">{k.care_of}</dd></div> : null}
              <div><dt className="text-xs text-muted-foreground">ABC / APAAR ID</dt><dd className="font-semibold">{k.abc_id ? formatAbcId(k.abc_id) : "Not found in DigiLocker — you can add it later"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground"><MapPin className="mr-1 inline h-3 w-3" />Address</dt><dd className="font-semibold">{[k.address.line1, k.address.line2, k.address.city, k.address.state, k.address.pincode].filter(Boolean).join(", ")}</dd></div>
            </dl>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-3 rounded-2xl border p-5">
            <div className="flex items-center gap-2 font-semibold"><Lock className="h-4 w-4 text-primary" /> How it works</div>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>Enter the mobile number linked to your Aadhaar.</li>
              <li>{mode === "digilocker" ? "You are taken to DigiLocker (a Government of India service). Sign in and allow Sri Sri University to read your eAadhaar." : "DigiLocker sends a one-time password to that mobile."}</li>
              <li>Your verified name, date of birth, gender and address fill this application automatically — and your ABC / APAAR ID, if it is in your DigiLocker.</li>
            </ol>
            <p className="text-xs text-muted-foreground">No DigiLocker account? It is created in the same flow with your Aadhaar and OTP. <a href="https://www.digilocker.gov.in" target="_blank" rel="noreferrer" className="text-primary underline">digilocker.gov.in <ExternalLink className="inline h-3 w-3" /></a></p>
          </div>

          <div className="space-y-3 rounded-2xl border p-5">
            {!ref ? (
              <>
                <Field label="Aadhaar-linked mobile number" required hint="10 digits, without +91">
                  <Input inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} autoComplete="tel" />
                </Field>
                {mode === "mock" ? (
                  <details className="rounded-xl border border-dashed border-gold/60 bg-gold/5 p-3 text-sm">
                    <summary className="flex cursor-pointer items-center gap-2 font-semibold"><FlaskConical className="h-4 w-4 text-gold" /> Test mode — simulated eAadhaar data</summary>
                    <p className="mt-2 text-xs text-muted-foreground">DigiLocker is not connected on this server, so it is simulated. In production these values come from your eAadhaar and cannot be typed. Edit them to test with your own details.</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label="Name on Aadhaar" className="sm:col-span-2"><Input value={sim.name} onChange={(e) => setS("name", e.target.value)} /></Field>
                      <Field label="Date of birth on Aadhaar"><Input type="date" value={sim.dob} onChange={(e) => setS("dob", e.target.value)} /></Field>
                      <Field label="Gender on Aadhaar"><Select value={sim.gender} onChange={(e) => setS("gender", e.target.value)}><option value="female">Female</option><option value="male">Male</option><option value="other">Transgender / other</option></Select></Field>
                      <Field label="Care of (S/O, D/O)" className="sm:col-span-2"><Input value={sim.careOf} onChange={(e) => setS("careOf", e.target.value)} /></Field>
                      <Field label="Address line" className="sm:col-span-2"><Input value={sim.address.line1} onChange={(e) => setS("address.line1", e.target.value)} /></Field>
                      <Field label="District / city"><Input value={sim.address.city} onChange={(e) => setS("address.city", e.target.value)} /></Field>
                      <Field label="State"><Select value={sim.address.state} onChange={(e) => setS("address.state", e.target.value)}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
                      <Field label="PIN"><Input inputMode="numeric" value={sim.address.pincode} onChange={(e) => setS("address.pincode", e.target.value.replace(/\D/g, "").slice(0, 6))} /></Field>
                      <Field label="ABC / APAAR ID in DigiLocker" hint="Clear it to test an applicant who has no ABC ID yet" className="sm:col-span-2"><Input inputMode="numeric" value={sim.abcId} onChange={(e) => setS("abcId", e.target.value.replace(/\D/g, "").slice(0, 12))} /></Field>
                    </div>
                  </details>
                ) : null}
                <Button type="button" variant="gold" className="w-full" loading={pending} disabled={mobile.length !== 10} onClick={start}><Send /> {mode === "digilocker" ? "Continue to DigiLocker" : "Verify with DigiLocker"}</Button>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm">Enter the OTP DigiLocker sent to <strong>+91 {mobile.slice(0, 2)}xxxxxx{mobile.slice(-2)}</strong>.</p>
                <Field label="DigiLocker OTP" hint={mode === "mock" ? "Test mode accepts 123456" : undefined}><Input inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className="text-center text-xl tracking-[0.5em]" autoFocus /></Field>
                <Button type="button" loading={pending} disabled={otp.length !== 6} onClick={() => run(() => actions.confirmKyc(draft.tracking_id, ref, otp), () => toast.success("Aadhaar verified — details fetched from DigiLocker"))}><ShieldCheck /> Verify &amp; fetch details</Button>
                <button type="button" className="text-xs text-primary underline" onClick={() => { setRef(null); setOtp(""); }}>Change mobile / start again</button>
              </div>
            )}
          </div>
        </div>
      )}
      <NavRow onBack={onBack} next={draft.aadhaar_verified ? onNext : undefined} pending={pending} disabled={!draft.aadhaar_verified} />
      {!draft.aadhaar_verified ? <p className="mt-2 text-right text-xs text-muted-foreground">Aadhaar verification is required to continue.</p> : null}
    </div>
  );
}
