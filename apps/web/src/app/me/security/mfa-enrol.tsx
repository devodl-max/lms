"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { QrCode, Trash2, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { fmtDateTime } from "@/lib/utils";

export function MfaEnrol({ verified, mandatory }: { verified: { id: string; name: string; created_at: string }[]; mandatory: boolean }) {
  const router = useRouter();
  const supabase = createClient();
  const [enrolling, setEnrolling] = React.useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function start() {
    setBusy(true);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator " + new Date().toLocaleDateString() });
    setBusy(false);
    if (error) return toast.error(error.message);
    setEnrolling({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function confirm() {
    if (!enrolling) return;
    setBusy(true);
    const { data: ch, error: cErr } = await supabase.auth.mfa.challenge({ factorId: enrolling.id });
    if (cErr) { setBusy(false); return toast.error(cErr.message); }
    const { error } = await supabase.auth.mfa.verify({ factorId: enrolling.id, challengeId: ch.id, code });
    setBusy(false);
    if (error) return toast.error("Invalid code. Try again.");
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await supabase.from("profiles").update({ mfa_enrolled: true }).eq("id", user.id);
    toast.success("Two-factor authentication enabled");
    setEnrolling(null);
    router.push("/me");
    router.refresh();
  }
  async function remove(id: string) {
    if (mandatory && verified.length <= 1) return toast.error("Staff accounts must keep at least one authenticator.");
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) return toast.error(error.message);
    toast.success("Authenticator removed");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {verified.length ? (
        <ul className="divide-y rounded-xl border">
          {verified.map((f) => (
            <li key={f.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green" /> {f.name} <span className="text-xs text-muted-foreground">added {fmtDateTime(f.created_at)}</span></span>
              <Button variant="ghost" size="icon-sm" onClick={() => remove(f.id)} aria-label="Remove authenticator"><Trash2 /></Button>
            </li>
          ))}
        </ul>
      ) : null}

      {enrolling ? (
        <div className="grid gap-4 rounded-xl border bg-sand/40 p-4 sm:grid-cols-[180px_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrolling.qr} alt="Scan this QR code with your authenticator app" className="h-44 w-44 rounded-lg bg-card p-2" />
          <div className="space-y-3">
            <p className="text-sm">1. Scan the QR code in your authenticator app.<br />2. Enter the 6-digit code it shows.</p>
            <p className="break-all rounded bg-card px-2 py-1 font-mono text-xs">Manual key: {enrolling.secret}</p>
            <Field label="6-digit code"><Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} className="max-w-[160px] text-center tracking-[0.4em]" /></Field>
            <div className="flex gap-2"><Button onClick={confirm} loading={busy} disabled={code.length !== 6}>Activate</Button><Button variant="ghost" onClick={() => setEnrolling(null)}>Cancel</Button></div>
          </div>
        </div>
      ) : (
        <Button onClick={start} loading={busy} variant={verified.length ? "outline" : "default"}><QrCode /> {verified.length ? "Add another authenticator" : "Set up authenticator"}</Button>
      )}
    </div>
  );
}

export function SessionsList({ rows }: { rows: { created_at: string; ip: string | null; user_agent: string | null; action: string }[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">No sign-in history yet.</p>;
  return (
    <ul className="divide-y text-sm">
      {rows.map((r, i) => (
        <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="font-medium capitalize">{r.action}</span>
          <span className="text-muted-foreground">{fmtDateTime(r.created_at)}</span>
          <span className="font-mono text-xs text-muted-foreground">{r.ip}</span>
          <span className="w-full truncate text-xs text-muted-foreground sm:w-auto sm:max-w-[260px]">{r.user_agent}</span>
        </li>
      ))}
    </ul>
  );
}
