"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, BadgeCheck, Camera, CheckCircle2, Eye, FileImage, Fingerprint, Loader2, Maximize2, Mic, Monitor, PlayCircle, ScanFace, ShieldCheck, Wifi, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Steps } from "@/components/ui/blocks";
import { Checkbox, Progress } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/input";
import { cn, fmtDateTime } from "@/lib/utils";
import { fmtDuration } from "@/lib/exam/time";
import type { DeviceInfo, IdentityCheck } from "@/lib/exam/types";
import { useExamHeader } from "../../_components/exam-shell";
import { Webcam, type WebcamHandle, type WebcamStatus } from "../../_components/webcam";
import { startAttempt, verifyIdentityAction } from "../actions";

type ExamInfo = { id: string; title: string; startsAt: string; endsAt: string; durationMinutes: number; graceMinutes: number; maxMarks: number; config: Record<string, unknown> };
const STEPS = ["Device & browser", "Identity", "Rules & consent", "Start"];

async function fingerprint(parts: string[]) {
  const data = new TextEncoder().encode(parts.join("|"));
  try {
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  } catch {
    return parts.join("|").length.toString(16);
  }
}

/** Downscale an image file to <= maxW px JPEG so the upload stays small. */
async function shrinkImage(file: File, maxW = 1280, quality = 0.8): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, maxW / img.width);
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", quality));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function CheckRow({ ok, label, hint, icon: Icon, pending }: { ok: boolean | null; label: string; hint?: string; icon: React.ElementType; pending?: boolean }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", ok ? "bg-green/10 text-green" : ok === false ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{label}</div>
        {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
      </div>
      {pending ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : ok ? <CheckCircle2 className="h-5 w-5 text-green" /> : ok === false ? <XCircle className="h-5 w-5 text-destructive" /> : <span className="text-xs text-muted-foreground">pending</span>}
    </li>
  );
}

export function ChecksWizard({ exam, attemptId, aadhaarVerified, studentName, initialIdentity, serverNow, simulateCamera = false }: { exam: ExamInfo; attemptId: string; aadhaarVerified: boolean; studentName: string; initialIdentity: IdentityCheck; serverNow: string; simulateCamera?: boolean }) {
  const router = useRouter();
  const header = useExamHeader();
  const [step, setStep] = React.useState(0);
  const skew = React.useMemo(() => Date.parse(serverNow) - Date.now(), [serverNow]);
  const [now, setNow] = React.useState(() => Date.now() + skew);

  // Step 1: device
  const [screenOk, setScreenOk] = React.useState<boolean | null>(null);
  const [online, setOnline] = React.useState<boolean | null>(null);
  const [fsOk, setFsOk] = React.useState<boolean | null>(null);
  const [media, setMedia] = React.useState<WebcamStatus | null>(null);
  const [mediaRequested, setMediaRequested] = React.useState(false);
  const camRef = React.useRef<WebcamHandle>(null);

  // Step 2: identity
  const [photo, setPhoto] = React.useState<string | null>(null);
  const [idPath, setIdPath] = React.useState<string | null>(initialIdentity.id_ref?.replace(/^exam-media\//, "") ?? null);
  const [idName, setIdName] = React.useState<string | null>(initialIdentity.id_ref ? "ID document on file" : null);
  const [uploadingId, setUploadingId] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [identity, setIdentity] = React.useState<{ score: number; passed: boolean; liveness: boolean } | null>(initialIdentity.face_match_score !== undefined ? { score: initialIdentity.face_match_score, passed: !!initialIdentity.passed, liveness: !!initialIdentity.liveness_passed } : null);

  // Step 3: consent
  const [consentProctor, setConsentProctor] = React.useState(false);
  const [consentRules, setConsentRules] = React.useState(false);
  const [starting, setStarting] = React.useState(false);

  React.useEffect(() => {
    header.set({ examName: exam.title, proctoring: "off" });
    const tick = () => {
      setNow(Date.now() + skew);
      setOnline(navigator.onLine);
    };
    tick();
    const i = setInterval(tick, 1000);
    setScreenOk(window.innerWidth >= 1024 && window.innerHeight >= 600);
    setFsOk(!!document.fullscreenEnabled);
    const onResize = () => setScreenOk(window.innerWidth >= 1024 && window.innerHeight >= 600);
    window.addEventListener("resize", onResize);
    return () => {
      clearInterval(i);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startsIn = Math.round((Date.parse(exam.startsAt) - now) / 1000);
  const deviceOk = !!screenOk && !!online && !!fsOk && !!media?.camera;
  const deviceSoftOk = !!online && !!media?.camera; // small screens get a warning, not a block

  function capture() {
    const url = camRef.current?.capture(480, 0.7);
    if (!url) return toast.error("Camera not ready yet");
    setPhoto(url);
    setIdentity(null);
  }

  async function uploadId(file: File) {
    setUploadingId(true);
    try {
      const blob = await shrinkImage(file);
      const fd = new FormData();
      fd.append("attemptId", attemptId);
      fd.append("kind", "id");
      fd.append("file", new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }));
      const res = await fetch("/api/exam/upload", { method: "POST", body: fd });
      const json = (await res.json()) as { path?: string; error?: string };
      if (!res.ok || !json.path) throw new Error(json.error ?? "Upload failed");
      setIdPath(json.path);
      setIdName(file.name);
      toast.success("ID document uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploadingId(false);
    }
  }

  async function verify() {
    if (!photo) return toast.error("Capture your photo first");
    setVerifying(true);
    const r = await verifyIdentityAction({ attemptId, photoDataUrl: photo, idPath: idPath ?? undefined });
    setVerifying(false);
    if (!r.ok) return toast.error(r.error);
    setIdentity({ score: r.score, passed: r.passed, liveness: r.liveness });
    if (r.passed) toast.success(`Biometric verification passed (${Math.round(r.score * 100)}% match)`);
    else toast.warning(`Face match ${Math.round(r.score * 100)}% is below the 70% threshold. You may retake the photo; a proctor will review.`);
  }

  async function start() {
    setStarting(true);
    const parts = [navigator.userAgent, navigator.platform, String(screen.width), String(screen.height), String(screen.colorDepth), Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language, String(navigator.hardwareConcurrency ?? "")];
    const deviceInfo: DeviceInfo = {
      ua: navigator.userAgent.slice(0, 500),
      platform: navigator.platform,
      screen: { w: screen.width, h: screen.height, dpr: window.devicePixelRatio },
      fullscreen: !!document.fullscreenEnabled,
      camera: !!media?.camera,
      mic: !!media?.mic,
      online: navigator.onLine,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      language: navigator.language,
      cores: navigator.hardwareConcurrency,
      fingerprint: await fingerprint(parts),
    };
    const r = await startAttempt({ attemptId, deviceInfo, consent: true });
    if (!r.ok) {
      setStarting(false);
      return toast.error(r.error);
    }
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      /* user can enable later from the room */
    }
    router.replace(`/exam/${exam.id}/room`);
  }

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-8">
      <div className="mb-6 rounded-2xl ssu-gradient p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-gold-light">Pre-exam checks</div>
            <h1 className="font-display text-2xl font-semibold">{exam.title}</h1>
            <p className="mt-1 text-sm text-white/80">{fmtDateTime(exam.startsAt)} · {exam.durationMinutes} min · {exam.maxMarks} marks · grace {exam.graceMinutes} min</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-2 text-center ring-1 ring-white/20">
            <div className="text-[11px] uppercase tracking-wide text-white/70">{startsIn > 0 ? "Starts in" : "Exam is live"}</div>
            <div className="font-mono text-xl font-bold tabular-nums">{startsIn > 0 ? fmtDuration(startsIn) : fmtDuration(Math.max(0, (Date.parse(exam.endsAt) - now) / 1000)) + " left"}</div>
          </div>
        </div>
        <div className="mt-4 rounded-xl bg-card/95 p-3 text-ink"><Steps steps={STEPS} current={step} /></div>
      </div>

      {step === 0 ? (
        <Card>
          <CardHeader><CardTitle className="font-display">Device &amp; browser check</CardTitle><CardDescription>Use a laptop or desktop with a webcam. Allow camera and microphone when prompted.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-[1fr_280px]">
            <ul className="space-y-2">
              <CheckRow icon={Monitor} ok={screenOk} label="Screen size" hint={screenOk === false ? "Minimum 1024×600 recommended; you can continue but the layout will be cramped." : "Desktop-class screen detected"} />
              <CheckRow icon={Wifi} ok={online} label="Internet connection" hint="Answers autosave every 15 seconds; if you drop offline they are kept locally and synced." />
              <CheckRow icon={Maximize2} ok={fsOk} label="Full-screen support" hint="The exam runs in full screen; leaving it is recorded." />
              <CheckRow icon={Camera} ok={media ? media.camera : null} pending={mediaRequested && !media} label={media?.simulated ? "Camera (simulated, test mode)" : "Camera permission"} hint={media?.error ?? (simulateCamera ? "Required for identity verification and AI proctoring. Test mode: without a webcam a simulated camera is used." : "Required for identity verification and AI proctoring.")} />
              <CheckRow icon={Mic} ok={media ? media.mic : null} pending={mediaRequested && !media} label="Microphone permission" hint="Audio is monitored for voices during the exam." />
            </ul>
            <div className="space-y-3">
              {mediaRequested ? <Webcam ref={camRef} audio allowSimulated={simulateCamera} className="aspect-[4/3] w-full" onStatus={setMedia} /> : (
                <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/40 text-center text-sm text-muted-foreground"><Camera className="h-8 w-8" />Camera preview</div>
              )}
              <Button className="w-full" variant={media?.camera ? "success" : "default"} onClick={() => setMediaRequested(true)} disabled={!!media?.camera}>
                <Camera /> {media?.camera ? "Camera & mic allowed" : "Allow camera & microphone"}
              </Button>
            </div>
          </CardContent>
          <div className="flex justify-between p-5 pt-0">
            <Button variant="ghost" onClick={() => router.push("/student/exams")}><ArrowLeft /> Back</Button>
            <Button onClick={() => setStep(1)} disabled={!deviceSoftOk}>{deviceOk ? "Continue" : "Continue with warnings"} <ArrowRight /></Button>
          </div>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardHeader><CardTitle className="font-display flex items-center gap-2"><ScanFace className="h-5 w-5 text-primary" /> Identity verification</CardTitle><CardDescription>Capture a live photo and upload your photo ID. The proctoring service performs biometric face-matching.</CardDescription></CardHeader>
          <CardContent className="grid gap-5 md:grid-cols-3">
            <div className="space-y-2">
              <Label>1. Live photo</Label>
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="Captured" className="aspect-[4/3] w-full rounded-xl object-cover ring-2 ring-green/50" />
              ) : (
                <Webcam ref={camRef} allowSimulated={simulateCamera} className="aspect-[4/3] w-full" onStatus={(s) => setMedia((m) => m ?? s)} />
              )}
              <Button variant={photo ? "outline" : "default"} className="w-full" onClick={photo ? () => setPhoto(null) : capture}><Camera /> {photo ? "Retake" : "Capture photo"}</Button>
            </div>
            <div className="space-y-2">
              <Label>2. Photo ID document</Label>
              <label className={cn("flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center text-sm", idPath ? "border-green/50 bg-green/5" : "bg-muted/40 hover:bg-muted")}>
                {uploadingId ? <Loader2 className="h-7 w-7 animate-spin" /> : idPath ? <BadgeCheck className="h-7 w-7 text-green" /> : <FileImage className="h-7 w-7 text-muted-foreground" />}
                <span className="font-medium">{idName ?? "Upload Aadhaar / passport / college ID (image)"}</span>
                <span className="text-xs text-muted-foreground">JPG or PNG, resized before upload</span>
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadId(e.target.files[0])} />
              </label>
              <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", aadhaarVerified ? "border-green/40 bg-green/5 text-green" : "border-gold/40 bg-gold/10 text-ink")}>
                <Fingerprint className="h-4 w-4" /> Aadhaar {aadhaarVerified ? "verified on profile" : "not verified on profile"}
              </div>
            </div>
            <div className="space-y-2">
              <Label>3. Biometric face-match</Label>
              <div className="rounded-xl border bg-card p-4">
                {identity ? (
                  <div className="text-center">
                    <div className={cn("mx-auto flex h-20 w-20 items-center justify-center rounded-full text-xl font-bold ring-4", identity.passed ? "bg-green/10 text-green ring-green/30" : "bg-destructive/10 text-destructive ring-destructive/30")}>{Math.round(identity.score * 100)}%</div>
                    <div className="mt-2 font-semibold">{identity.passed ? "Verified" : "Below threshold"}</div>
                    <div className="text-xs text-muted-foreground">Liveness {identity.liveness ? "passed" : "failed"} · threshold 70%</div>
                    <Progress value={identity.score * 100} tone={identity.passed ? "green" : "maroon"} className="mt-3" />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 py-4 text-center text-sm text-muted-foreground"><Eye className="h-7 w-7" />Capture your photo, then verify.</div>
                )}
              </div>
              <Button className="w-full" variant="gold" onClick={verify} loading={verifying} disabled={!photo}><ShieldCheck /> {identity ? "Verify again" : "Verify identity"}</Button>
            </div>
          </CardContent>
          <div className="flex justify-between p-5 pt-0">
            <Button variant="ghost" onClick={() => setStep(0)}><ArrowLeft /> Back</Button>
            <Button onClick={() => setStep(2)} disabled={!identity}>Continue <ArrowRight /></Button>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card>
          <CardHeader><CardTitle className="font-display">Rules &amp; consent</CardTitle><CardDescription>Please read carefully. The exam is remotely proctored.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <ul className="grid gap-2 text-sm md:grid-cols-2">
              {[
                "Stay in full-screen; switching tabs or windows is flagged and counted.",
                "Keep your face visible to the camera; no other person may be in the room.",
                "No phones, books, headphones or talking. Audio is monitored.",
                "AI monitoring (eye-tracking, multiple-face and object detection) runs throughout.",
                "A live proctor may add notes or terminate the attempt for malpractice.",
                `Answers autosave every 15 s; if disconnected you can resume within ${exam.graceMinutes} min of grace after the end time.`,
                "The timer continues even if you leave the room. Submission is final.",
                "Scratchpad drawings and notes are saved with your attempt.",
              ].map((r) => (
                <li key={r} className="flex items-start gap-2 rounded-lg bg-muted/40 p-2.5"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green" />{r}</li>
              ))}
            </ul>
            <div className="rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm">
              <div className="font-semibold">Data retention notice</div>
              Your identity photo, ID document, webcam recording and proctoring flags are retained for <strong>5 years</strong> from the exam date as required by UGC regulations, then purged unless a legal hold applies. See the Privacy Policy.
            </div>
            <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
              <Checkbox checked={consentProctor} onCheckedChange={(v) => setConsentProctor(v === true)} className="mt-0.5" />
              <span>I consent to webcam, microphone and screen monitoring, biometric verification and recording of this exam session (consent version proctoring-v1).</span>
            </label>
            <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
              <Checkbox checked={consentRules} onCheckedChange={(v) => setConsentRules(v === true)} className="mt-0.5" />
              <span>I have read the rules and understand that malpractice may lead to termination and disciplinary action.</span>
            </label>
          </CardContent>
          <div className="flex justify-between p-5 pt-0">
            <Button variant="ghost" onClick={() => setStep(1)}><ArrowLeft /> Back</Button>
            <Button onClick={() => setStep(3)} disabled={!consentProctor || !consentRules}>Continue <ArrowRight /></Button>
          </div>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card>
          <CardHeader><CardTitle className="font-display">Ready to start</CardTitle><CardDescription>Summary of your checks. The timer starts when you press Start.</CardDescription></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {[
              { l: "Student", v: studentName },
              { l: "Device", v: deviceOk ? "All checks passed" : "Passed with warnings" },
              { l: "Identity", v: identity ? `${Math.round(identity.score * 100)}% face match · ${identity.passed ? "verified" : "review"}` : "—" },
              { l: "Aadhaar", v: aadhaarVerified ? "Verified" : "Not verified" },
              { l: "Consent", v: "Proctoring v1 accepted" },
              { l: "Duration", v: `${exam.durationMinutes} minutes (ends by ${fmtDateTime(exam.endsAt)})` },
            ].map((r) => (
              <div key={r.l} className="rounded-xl border bg-card p-3"><div className="text-[11px] uppercase tracking-wide text-muted-foreground">{r.l}</div><div className="font-medium">{r.v}</div></div>
            ))}
            {startsIn > 0 ? <div className="sm:col-span-2 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm">The exam starts at {fmtDateTime(exam.startsAt)}. The Start button activates in <Badge variant="gold">{fmtDuration(startsIn)}</Badge>.</div> : null}
          </CardContent>
          <div className="flex justify-between p-5 pt-0">
            <Button variant="ghost" onClick={() => setStep(2)} disabled={starting}><ArrowLeft /> Back</Button>
            <Button size="lg" variant="success" onClick={start} loading={starting} disabled={startsIn > 0}><PlayCircle /> Start exam</Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
