"use client";
import * as React from "react";
import { toast } from "sonner";
import { CheckCircle2, Mail, Smartphone, Send, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Textarea } from "@/components/ui/input";
import { fmtDate } from "@/lib/utils";
import { INDIAN_STATES } from "@/lib/apply-catalog";
import type { Address } from "@/lib/apply";
import * as actions from "./actions";
import { CheckRow, LockedValue, NavRow, SectionTitle, StepTitle, Verified, type RunFn } from "./ui";
import type { DraftState } from "./types";

const blankAddr = (a?: Partial<Address>): Address => ({ line1: a?.line1 ?? "", line2: a?.line2 ?? "", city: a?.city ?? "", state: a?.state ?? "Odisha", pincode: a?.pincode ?? "", country: a?.country ?? "India" });

function AddressFields({ prefix, value, onChange }: { prefix: string; value: Address; onChange: (k: keyof Address, v: string) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={`${prefix} — house / street`} required className="sm:col-span-2"><Textarea rows={2} value={value.line1} onChange={(e) => onChange("line1", e.target.value)} /></Field>
      <Field label={`${prefix} — locality / post office`} className="sm:col-span-2"><Input value={value.line2 ?? ""} onChange={(e) => onChange("line2", e.target.value)} /></Field>
      <Field label={`${prefix} — city / district`} required><Input value={value.city} onChange={(e) => onChange("city", e.target.value)} /></Field>
      <Field label={`${prefix} — state`} required><Select value={value.state} onChange={(e) => onChange("state", e.target.value)}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      <Field label={`${prefix} — PIN code`} required><Input inputMode="numeric" value={value.pincode} onChange={(e) => onChange("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))} /></Field>
    </div>
  );
}

/** Step 3 — personal details (name / DOB / gender locked to DigiLocker) and email + mobile OTP. */
export function StepPersonal({ draft, pending, run, onNext, onBack }: { draft: DraftState; pending: boolean; run: RunFn; onNext: () => void; onBack: () => void }) {
  const a = draft.applicant;
  const k = draft.kyc;
  const [form, setForm] = React.useState({
    email: a.email ?? draft.email ?? "",
    mobile: a.mobile ?? draft.mobile ?? "",
    alt_mobile: a.alt_mobile ?? "",
    father_name: a.father_name ?? "",
    mother_name: a.mother_name ?? "",
    guardian_name: a.guardian_name ?? "",
    category: a.category ?? "GEN",
    pwd: a.pwd ?? false,
    pwd_type: a.pwd_type ?? "",
    pwd_percent: a.pwd_percent ?? "",
    nationality: a.nationality ?? "Indian",
    religion: a.religion ?? "",
    marital_status: a.marital_status ?? "single",
    mother_tongue: a.mother_tongue ?? "",
    blood_group: a.blood_group ?? "",
    domicile_state: a.domicile_state ?? k?.address.state ?? "Odisha",
    area: a.area ?? "urban",
    employment_status: a.employment_status ?? "not_employed",
    permanent_address: blankAddr(a.permanent_address ?? k?.address),
    same_address: a.same_address ?? true,
    address: blankAddr(a.same_address === false ? a.address : undefined),
  });
  const [saved, setSaved] = React.useState(!!a.father_name);
  const [codes, setCodes] = React.useState({ email: "", sms: "" });
  const [sent, setSent] = React.useState({ email: false, sms: false });
  const set = <K extends keyof typeof form>(key: K, v: (typeof form)[K]) => { setSaved(false); setForm((f) => ({ ...f, [key]: v })); };
  const setAddr = (which: "permanent_address" | "address") => (key: keyof Address, v: string) => { setSaved(false); setForm((f) => ({ ...f, [which]: { ...f[which], [key]: v } })); };
  const bothVerified = !!draft.email_verified_at && !!draft.mobile_verified_at;

  return (
    <div>
      <StepTitle icon={UserRound} title="Personal details" hint="Fields marked * are required. Name, date of birth and gender come from your Aadhaar and cannot be changed here." />

      <SectionTitle>Identity (from DigiLocker)</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <LockedValue label="Full name" value={a.full_name} />
        <LockedValue label="Date of birth" value={fmtDate(a.dob)} />
        <LockedValue label="Gender" value={<span className="capitalize">{a.gender}</span>} />
      </div>

      <SectionTitle>Family</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Father's name" required><Input value={form.father_name} onChange={(e) => set("father_name", e.target.value)} /></Field>
        <Field label="Mother's name" required><Input value={form.mother_name} onChange={(e) => set("mother_name", e.target.value)} /></Field>
        <Field label="Guardian's name" hint="If different from parents"><Input value={form.guardian_name} onChange={(e) => set("guardian_name", e.target.value)} /></Field>
        <Field label="Marital status" required><Select value={form.marital_status} onChange={(e) => set("marital_status", e.target.value)}><option value="single">Unmarried</option><option value="married">Married</option><option value="other">Other</option></Select></Field>
      </div>

      <SectionTitle>Contact</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Email" required><Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></Field>
        <Field label="Mobile (10 digits)" required><Input inputMode="numeric" value={form.mobile} onChange={(e) => set("mobile", e.target.value.replace(/\D/g, "").slice(0, 10))} autoComplete="tel" /></Field>
        <Field label="Alternate mobile"><Input inputMode="numeric" value={form.alt_mobile} onChange={(e) => set("alt_mobile", e.target.value.replace(/\D/g, "").slice(0, 10))} /></Field>
      </div>

      <SectionTitle hint="Used for reservation, fee concessions and UGC returns.">Category &amp; background</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Category" required><Select value={form.category} onChange={(e) => set("category", e.target.value)}><option value="GEN">General</option><option value="EWS">EWS</option><option value="OBC">OBC (non-creamy layer)</option><option value="SC">SC</option><option value="ST">ST</option></Select></Field>
        <Field label="Nationality" required><Select value={form.nationality} onChange={(e) => set("nationality", e.target.value)}><option>Indian</option><option>NRI</option><option>OCI</option><option>Foreign national</option></Select></Field>
        <Field label="State of domicile" required><Select value={form.domicile_state} onChange={(e) => set("domicile_state", e.target.value)}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}<option>Outside India</option></Select></Field>
        <Field label="Area" required><Select value={form.area} onChange={(e) => set("area", e.target.value)}><option value="urban">Urban</option><option value="rural">Rural</option></Select></Field>
        <Field label="Religion"><Select value={form.religion} onChange={(e) => set("religion", e.target.value)}><option value="">Prefer not to say</option>{["Hindu", "Muslim", "Christian", "Sikh", "Buddhist", "Jain", "Other"].map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="Mother tongue"><Input value={form.mother_tongue} onChange={(e) => set("mother_tongue", e.target.value)} /></Field>
        <Field label="Blood group"><Select value={form.blood_group} onChange={(e) => set("blood_group", e.target.value)}><option value="">—</option>{["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => <option key={b}>{b}</option>)}</Select></Field>
        <Field label="Current status" required><Select value={form.employment_status} onChange={(e) => set("employment_status", e.target.value)}><option value="employed">Working professional</option><option value="self_employed">Self-employed / business</option><option value="student">Student</option><option value="not_employed">Not employed</option></Select></Field>
      </div>
      <CheckRow className="mt-4" checked={form.pwd} onChange={(v) => set("pwd", v)} label="I am a person with disability (PwD)" />
      {form.pwd ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label="Type of disability" required><Select value={form.pwd_type} onChange={(e) => set("pwd_type", e.target.value)}><option value="">Choose…</option>{["Locomotor", "Visual impairment", "Hearing impairment", "Speech and language", "Intellectual / learning", "Autism spectrum", "Multiple disabilities", "Other (RPwD Act 2016)"].map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Disability %" hint="As on the UDID certificate"><Input inputMode="numeric" value={form.pwd_percent} onChange={(e) => set("pwd_percent", e.target.value.replace(/\D/g, "").slice(0, 3))} /></Field>
        </div>
      ) : null}

      <SectionTitle hint="Pre-filled from Aadhaar. Update it if you have moved.">Permanent address</SectionTitle>
      <AddressFields prefix="Permanent" value={form.permanent_address} onChange={setAddr("permanent_address")} />
      <CheckRow className="mt-4" checked={form.same_address} onChange={(v) => set("same_address", v)} label="Correspondence address is the same as permanent address" />
      {!form.same_address ? (
        <div className="mt-4">
          <SectionTitle>Correspondence address</SectionTitle>
          <AddressFields prefix="Correspondence" value={form.address} onChange={setAddr("address")} />
        </div>
      ) : null}

      <div className="mt-5 flex justify-end">
        <Button type="button" variant={saved ? "outline" : "default"} loading={pending} onClick={() => run(() => actions.savePersonal(draft.tracking_id, { ...form, address: form.same_address ? undefined : form.address }), () => { setSaved(true); toast.success("Details saved"); })}>
          {saved ? <><CheckCircle2 /> Saved</> : "Save details"}
        </Button>
      </div>

      {saved ? (
        <>
          <SectionTitle hint="We send a one-time code to each.">Verify email and mobile</SectionTitle>
          <div className="grid gap-4 md:grid-cols-2">
            {([{ ch: "email" as const, icon: Mail, label: "Email", target: draft.email, at: draft.email_verified_at }, { ch: "sms" as const, icon: Smartphone, label: "Mobile", target: draft.mobile, at: draft.mobile_verified_at }]).map((v) => (
              <div key={v.ch} className="rounded-2xl border p-4">
                <div className="flex items-center justify-between"><div className="flex items-center gap-2 font-semibold"><v.icon className="h-4 w-4 text-primary" /> {v.label}</div><Verified at={v.at} /></div>
                <div className="mt-1 truncate text-xs text-muted-foreground">{v.target}</div>
                {!v.at ? (
                  <div className="mt-3 flex gap-2">
                    {sent[v.ch] ? (
                      <>
                        <Input inputMode="numeric" maxLength={6} placeholder="6-digit code" value={codes[v.ch]} onChange={(e) => setCodes((c) => ({ ...c, [v.ch]: e.target.value.replace(/\D/g, "") }))} className="text-center tracking-[0.3em]" aria-label={`${v.label} verification code`} />
                        <Button type="button" loading={pending} onClick={() => run(() => actions.verifyContactOtp(draft.tracking_id, v.ch, codes[v.ch]), () => toast.success(`${v.label} verified`))}>Verify</Button>
                      </>
                    ) : (
                      <Button type="button" variant="gold" loading={pending} className="w-full" onClick={() => run(() => actions.sendContactOtp(draft.tracking_id, v.ch), () => { setSent((s) => ({ ...s, [v.ch]: true })); toast.success(`Code sent to your ${v.label.toLowerCase()} (mock adapters print it in the server log)`); })}><Send /> Send code</Button>
                    )}
                  </div>
                ) : null}
                {sent[v.ch] && !v.at ? <button type="button" className="mt-2 text-xs text-primary underline" onClick={() => run(() => actions.sendContactOtp(draft.tracking_id, v.ch), () => toast.success("Code re-sent"))}>Resend code</button> : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
      <NavRow onBack={onBack} next={bothVerified && saved ? onNext : undefined} pending={pending} disabled={!bothVerified || !saved} />
      {!bothVerified || !saved ? <p className="mt-2 text-right text-xs text-muted-foreground">Save your details and verify both email and mobile to continue.</p> : null}
    </div>
  );
}
