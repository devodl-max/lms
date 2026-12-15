"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, BookMarked, CheckCircle2, CloudDownload, ExternalLink, Info, ScrollText, Send, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Captcha } from "@/components/captcha";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";
import { ABC_ABOUT, ABC_LINKS, ABC_STEPS, demoAbcId, formatAbcId, testName, type DocType } from "@/lib/apply-catalog";
import * as actions from "./actions";
import { CheckRow, NavRow, SectionTitle, StepTitle, type RunFn } from "./ui";
import type { BatchInfo, DraftState, ProgramInfo } from "./types";

/* ------------------------------------------------------------------ 5 ABC / APAAR ID */
/** Re-run DigiLocker to pull the ABC ID created after the first eKYC (real: redirect; test mode: OTP inline). */
function FetchAbc({ draft, mode, pending, run, onFound }: { draft: DraftState; mode: "mock" | "digilocker"; pending: boolean; run: RunFn; onFound: (id: string | undefined) => void }) {
  const [ref, setRef] = React.useState<string | null>(null);
  const [otp, setOtp] = React.useState("");
  const [simAbc, setSimAbc] = React.useState(demoAbcId(draft.tracking_id + "abc"));
  const k = draft.kyc;
  const start = () => {
    const sim = mode === "mock" && k ? { name: k.name, dob: k.dob, gender: k.gender, careOf: k.care_of || undefined, address: { line1: k.address.line1, line2: k.address.line2 || undefined, city: k.address.city, state: k.address.state, pincode: k.address.pincode }, abcId: simAbc } : undefined;
    run(() => actions.startKyc(draft.tracking_id, draft.mobile ?? "", sim), (r) => {
      if (r.data?.redirectUrl) { window.location.href = r.data.redirectUrl; return; }
      setRef(r.data?.verificationRef ?? null);
    });
  };
  return (
    <div className="rounded-2xl border border-dashed p-4 text-sm">
      <div className="flex items-center gap-2 font-semibold"><CloudDownload className="h-4 w-4 text-primary" /> Already created it? Fetch it from DigiLocker</div>
      {!ref ? (
        <>
          {mode === "mock" ? <Field label="Test mode — ABC ID now in DigiLocker" className="mt-3"><Input inputMode="numeric" value={simAbc} onChange={(e) => setSimAbc(e.target.value.replace(/\D/g, "").slice(0, 12))} /></Field> : null}
          <Button type="button" variant="outline" size="sm" className="mt-3" loading={pending} onClick={start}>Fetch from DigiLocker</Button>
        </>
      ) : (
        <div className="mt-3 flex items-end gap-2">
          <Field label="DigiLocker OTP" hint="Test mode accepts 123456" className="flex-1"><Input inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} /></Field>
          <Button type="button" loading={pending} disabled={otp.length !== 6} onClick={() => run(() => actions.confirmKyc(draft.tracking_id, ref, otp), (r) => { setRef(null); setOtp(""); onFound(r.draft.kyc?.abc_id); })}>Fetch</Button>
        </div>
      )}
    </div>
  );
}

export function StepAbc({ draft, mode, pending, run, onNext, onBack }: { draft: DraftState; mode: "mock" | "digilocker"; pending: boolean; run: RunFn; onNext: () => void; onBack: () => void }) {
  const fromDl = draft.kyc?.abc_id ?? "";
  const [id, setId] = React.useState(formatAbcId(draft.abc_id ?? fromDl));
  const [mine, setMine] = React.useState(!!draft.abc_id);
  const digits = id.replace(/\D/g, "");
  const savedSame = !!draft.abc_id && draft.abc_id === digits;
  return (
    <div>
      <StepTitle icon={BookMarked} title="ABC / APAAR ID" hint="Mandatory for every UGC-recognised online programme." />
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
            <div className="mb-1 flex items-center gap-2 font-semibold text-primary"><Info className="h-4 w-4" /> What is it?</div>
            <p className="text-muted-foreground">{ABC_ABOUT}</p>
          </div>
          <div className="rounded-2xl border p-4">
            <div className="mb-2 font-semibold">Don&apos;t have one? Create it in 5 minutes</div>
            <ol className="space-y-3">
              {ABC_STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-3 text-sm">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold/25 text-xs font-bold text-maroon">{i + 1}</span>
                  <span><span className="font-semibold">{s.title}.</span> <span className="text-muted-foreground">{s.body}</span></span>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">{ABC_LINKS.map((l) => <Button key={l.href} asChild variant="outline" size="sm"><a href={l.href} target="_blank" rel="noreferrer">{l.label} <ExternalLink /></a></Button>)}</div>
            <p className="mt-3 text-xs text-muted-foreground">Your progress here is saved — come back with your tracking ID after creating the ID.</p>
          </div>
        </div>
        <div className="h-fit space-y-4 rounded-2xl border p-5">
          {fromDl && digits === fromDl ? <p className="rounded-lg bg-green/10 px-3 py-2 text-xs font-semibold text-green"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />Fetched from your DigiLocker — check it and save.</p> : null}
          <Field label="ABC / APAAR ID (12 digits)" required hint="Printed on your ABC ID card in DigiLocker → Issued documents">
            <Input inputMode="numeric" value={id} onChange={(e) => setId(formatAbcId(e.target.value))} placeholder="1234 5678 9012" className="text-center font-mono text-lg tracking-widest" />
          </Field>
          <CheckRow checked={mine} onChange={setMine} label="This ABC / APAAR ID is my own, created with my Aadhaar" />
          <p className="text-xs text-muted-foreground">The University uploads your credits and marksheets to this ID every semester. It is shown on your student profile and cannot be changed after enrolment without the OL Cell.</p>
          <Button type="button" className="w-full" loading={pending} disabled={digits.length !== 12 || !mine} variant={savedSame ? "outline" : "default"} onClick={() => run(() => actions.saveAbcId(draft.tracking_id, digits, mine), () => toast.success("ABC / APAAR ID saved"))}>
            {savedSame ? <><CheckCircle2 /> Saved</> : "Save ABC / APAAR ID"}
          </Button>
          {!savedSame && draft.aadhaar_verified ? (
            <FetchAbc draft={draft} mode={mode} pending={pending} run={run} onFound={(found) => {
              if (found) { setId(formatAbcId(found)); toast.success("ABC / APAAR ID fetched from DigiLocker"); }
              else toast.error("No ABC / APAAR ID found in your DigiLocker yet. Create it using the steps, then try again.");
            }} />
          ) : null}
        </div>
      </div>
      <NavRow onBack={onBack} next={savedSame ? onNext : undefined} pending={pending} disabled={!savedSame} />
    </div>
  );
}

/* ------------------------------------------------------------------ 6 documents */
export function StepDocuments({ draft, docTypes, pending, run, setDraft, onNext, onBack }: { draft: DraftState; docTypes: DocType[]; pending: boolean; run: RunFn; setDraft: (d: DraftState) => void; onNext: () => void; onBack: () => void }) {
  const [busy, setBusy] = React.useState<string | null>(null);
  async function upload(type: string, file: File) {
    if (file.size > 10 * 1024 * 1024) { toast.error("File is larger than 10 MB"); return; }
    setBusy(type);
    try {
      const fd = new FormData();
      fd.set("trackingId", draft.tracking_id); fd.set("type", type); fd.set("file", file);
      const res = await fetch("/api/apply/upload", { method: "POST", body: fd });
      const json = (await res.json()) as { ok: boolean; error?: string; document?: DraftState["documents"][number] };
      if (!res.ok || !json.ok || !json.document) throw new Error(json.error ?? "Upload failed");
      const doc = json.document;
      setDraft({ ...draft, documents: [...draft.documents.filter((d) => d.type !== type), doc] });
      toast.success("Uploaded");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  const required = docTypes.filter((d) => d.required);
  const done = required.every((d) => draft.documents.some((x) => x.type === d.type));
  const groups = [...new Set(docTypes.map((d) => d.group))];
  return (
    <div>
      <StepTitle icon={Upload} title="Upload documents" hint="JPG, PNG or PDF up to 10 MB each. The list follows your programme and what you declared." />
      <p className="mb-2 text-sm"><span className="font-semibold">{required.filter((d) => draft.documents.some((x) => x.type === d.type)).length}/{required.length}</span> required documents uploaded.</p>
      {groups.map((g) => (
        <div key={g}>
          <SectionTitle>{g}</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {docTypes.filter((d) => d.group === g).map((d) => {
              const doc = draft.documents.find((x) => x.type === d.type);
              return (
                <div key={d.type} className={cn("flex items-center gap-3 rounded-2xl border p-4", doc ? "border-green/40 bg-green/5" : "")}>
                  <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", doc ? "bg-green text-white" : "bg-sand text-maroon")}>{doc ? <CheckCircle2 className="h-5 w-5" /> : <Upload className="h-5 w-5" />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{d.label}{d.required ? <span className="text-destructive"> *</span> : null}</div>
                    <div className="truncate text-xs text-muted-foreground">{doc ? doc.file_ref.split("/").pop() : d.hint}</div>
                  </div>
                  <label className="shrink-0">
                    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busy === d.type} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(d.type, f); e.target.value = ""; }} aria-label={`Upload ${d.label}`} />
                    <span className={cn("inline-flex h-8 cursor-pointer items-center rounded-md border bg-card px-3 text-xs font-semibold hover:bg-muted", busy === d.type && "opacity-50")}>{busy === d.type ? "Uploading…" : doc ? "Replace" : "Choose file"}</span>
                  </label>
                  {doc ? <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${d.label}`} onClick={() => run(() => actions.removeDocument(draft.tracking_id, doc.id))}><Trash2 className="text-destructive" /></Button> : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <NavRow onBack={onBack} next={() => run(() => actions.documentsDone(draft.tracking_id), onNext)} pending={pending} disabled={!done} />
    </div>
  );
}

/* ------------------------------------------------------------------ 7 consent */
export function StepConsent({ draft, consent, pending, run, onNext, onBack }: { draft: DraftState; consent: { version: string; html: string }; pending: boolean; run: RunFn; onNext: () => void; onBack: () => void }) {
  const already = !!draft.consent_accepted_at && draft.privacy_version === consent.version;
  const [accepted, setAccepted] = React.useState(already);
  return (
    <div>
      <StepTitle icon={ScrollText} title="Declaration & privacy consent" hint={`Consent text version ${consent.version}. Please read before accepting.`} />
      <div className="max-h-72 overflow-y-auto rounded-2xl border bg-sand/30 p-4 text-sm" dangerouslySetInnerHTML={{ __html: consent.html }} />
      <CheckRow className="mt-4" checked={accepted} onChange={setAccepted} label="Accept declaration and consent">
        I have read the declaration and <Link href="/privacy" target="_blank" className="text-primary underline">privacy policy</Link>, and I give my consent (v{consent.version}).
      </CheckRow>
      {already ? <p className="mt-2 text-xs text-green">Accepted on {fmtDateTime(draft.consent_accepted_at)}.</p> : null}
      <NavRow onBack={onBack} next={() => (already ? onNext() : run(() => actions.acceptConsent(draft.tracking_id, consent.version, accepted), onNext))} pending={pending} disabled={!accepted} />
    </div>
  );
}

/* ------------------------------------------------------------------ 8 review + submit */
export function StepReview({ draft, program, batches, docTypes, pending, run, goto, onSubmitted }: { draft: DraftState; program: ProgramInfo; batches: BatchInfo[]; docTypes: DocType[]; pending: boolean; run: RunFn; goto: (s: number) => void; onSubmitted: (tid: string) => void }) {
  const [captcha, setCaptcha] = React.useState<string | null>(null);
  const a = draft.applicant;
  const batch = batches.find((b) => b.id === draft.batch_id);
  const req = docTypes.filter((d) => d.required);
  const checks = [
    { label: "Programme & batch", ok: !!draft.batch_id, step: 0, text: `${program.name} · ${batch?.intake_label ?? "—"}` },
    { label: "Aadhaar (DigiLocker)", ok: draft.aadhaar_verified, step: 1, text: draft.aadhaar_verified ? `Verified · ${a.full_name ?? ""} · DOB ${fmtDate(a.dob)}` : "Pending" },
    { label: "Personal details", ok: !!a.father_name && !!draft.email_verified_at && !!draft.mobile_verified_at, step: 2, text: `${draft.email ?? ""} · ${draft.mobile ?? ""} · ${a.category ?? ""}${a.pwd ? " · PwD" : ""}` },
    { label: "Academics & tests", ok: draft.academic_history.length >= 2, step: 3, text: [draft.academic_history.map((h) => `${h.level.replace("_", "-")}: ${h.status === "appearing" ? "awaited" : h.percentage + "%"}`).join(" · "), draft.entrance_tests.map((t) => `${testName(t.test, t.test_other)} ${t.percentile || t.score}`).join(", ")].filter(Boolean).join(" · ") },
    { label: "ABC / APAAR ID", ok: !!draft.abc_id, step: 4, text: draft.abc_id ? formatAbcId(draft.abc_id) : "Pending" },
    { label: "Documents", ok: req.every((d) => draft.documents.some((x) => x.type === d.type)), step: 5, text: `${draft.documents.length} uploaded · ${req.filter((d) => draft.documents.some((x) => x.type === d.type)).length}/${req.length} required` },
    { label: "Consent", ok: !!draft.consent_accepted_at, step: 6, text: draft.consent_accepted_at ? `v${draft.privacy_version} on ${fmtDate(draft.consent_accepted_at)}` : "Pending" },
  ];
  const allOk = checks.every((c) => c.ok);
  return (
    <div>
      <StepTitle icon={Send} title="Review & submit" hint="Everything green? Submit your application." />
      <ul className="divide-y rounded-2xl border">
        {checks.map((c) => (
          <li key={c.label} className="flex items-center gap-3 p-3">
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", c.ok ? "bg-green/10 text-green" : "bg-destructive/10 text-destructive")}>{c.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}</span>
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{c.label}</div><div className="truncate text-xs text-muted-foreground">{c.text}</div></div>
            <Button type="button" variant="ghost" size="sm" onClick={() => goto(c.step)}>Edit</Button>
          </li>
        ))}
      </ul>
      {draft.eligibility_check && draft.eligibility_check.warnings.length ? <p className="mt-3 rounded-xl bg-gold/10 p-3 text-xs"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" /> Eligibility warnings were noted; the admissions team will review them.</p> : null}
      <div className="mt-5 max-w-sm"><Captcha onToken={setCaptcha} /></div>
      <NavRow onBack={() => goto(6)} next={() => run(() => actions.submitApplication(draft.tracking_id, captcha ?? ""), (r) => { toast.success("Application submitted"); onSubmitted(r.data?.trackingId ?? draft.tracking_id); })} nextLabel="Submit application" pending={pending} disabled={!allOk || !captcha} />
    </div>
  );
}
