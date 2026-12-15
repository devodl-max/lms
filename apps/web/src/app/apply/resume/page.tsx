import Link from "next/link";
import type { Metadata } from "next";
import { RotateCcw, Mail, KeyRound } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Steps } from "@/components/ui/blocks";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/server";
import { TRACKING_COOKIE } from "@/lib/apply";
import { requestResumeOtp, confirmResume } from "./actions";

export const metadata: Metadata = { title: "Resume application" };

export default async function ResumePage({ searchParams }: PageProps<"/apply/resume">) {
  const sp = await searchParams;
  const sent = sp.sent === "1";
  const tid = typeof sp.tid === "string" ? sp.tid : "";
  const email = typeof sp.email === "string" ? sp.email : "";
  const error = typeof sp.error === "string" ? sp.error : "";
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 200) : "";
  const errorText: Record<string, string> = { format: "Check the tracking ID (SSU-26-AB12CD34) and email.", nomatch: "No application matches that tracking ID and email. A draft can be reopened only after its email was saved (Personal details step) — otherwise please start a new application.", code: "That code is invalid or expired." };
  // A draft already open in this browser needs no code: offer it directly.
  const held = (await cookies()).get(TRACKING_COOKIE)?.value;
  const { data: local } = held ? await createAdminClient().from("applications").select("tracking_id, status, programs(code, name)").eq("tracking_id", held).eq("status", "DRAFT").maybeSingle() : { data: null };
  return (
    <PublicShell>
      <PublicHero title="Resume your application" subtitle="We will email you a one-time code to reopen your draft securely." icon={RotateCcw} />
      <div className="mx-auto max-w-lg rounded-2xl border bg-card p-6 shadow-sm">
        <div className="mb-5"><Steps steps={["Tracking ID", "Email code", "Continue"]} current={sent ? 1 : 0} /></div>
        {local?.programs && !sent ? (
          <div className="mb-5 rounded-xl border border-green/40 bg-green/5 p-4 text-sm">
            <div className="font-semibold">Draft found in this browser</div>
            <p className="mt-1 text-muted-foreground">{local.programs.name} · <span className="font-mono">{local.tracking_id}</span></p>
            <Button asChild className="mt-3 w-full"><Link href={`/apply/${local.programs.code}`}>Continue this application</Link></Button>
          </div>
        ) : null}
        {error && (msg || errorText[error]) ? <p role="alert" className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{msg || errorText[error]}</p> : null}
        {sent ? (
          <form action={confirmResume} className="space-y-4">
            <input type="hidden" name="trackingId" value={tid} />
            <input type="hidden" name="email" value={email} />
            <p className="rounded-lg bg-green/10 px-3 py-2 text-sm text-green"><Mail className="mr-1 inline h-4 w-4" />Code sent to <strong>{email}</strong> (mock email adapter prints it in the server log).</p>
            <Field label="6-digit code"><Input name="code" inputMode="numeric" maxLength={6} className="text-center text-xl tracking-[0.5em]" autoFocus required /></Field>
            <Button type="submit" size="lg" className="w-full"><KeyRound /> Verify &amp; continue</Button>
            <Link href="/apply/resume" className="block text-center text-xs text-primary underline">Use a different tracking ID</Link>
          </form>
        ) : (
          <form action={requestResumeOtp} className="space-y-4">
            <Field label="Tracking ID" required><Input name="trackingId" defaultValue={tid} placeholder="SSU-26-AB12CD34" className="font-mono uppercase" required autoFocus /></Field>
            <Field label="Email used in the application" required><Input name="email" type="email" defaultValue={email} required /></Field>
            <Button type="submit" size="lg" variant="gold" className="w-full"><Mail /> Send code</Button>
            <p className="text-center text-xs text-muted-foreground">Lost your tracking ID? Email <a href="mailto:admissions.online@srisriuniversity.edu.in" className="underline">admissions.online@srisriuniversity.edu.in</a>.</p>
          </form>
        )}
      </div>
    </PublicShell>
  );
}
