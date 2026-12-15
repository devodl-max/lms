import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ShieldCheck, ShieldX, Award, User, GraduationCap, Hash, CalendarDays, IdCard } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { fmtDate, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Certificate verification" };
export const dynamic = "force-dynamic";

type Result = { valid: boolean; pending?: boolean; revoked?: boolean; revoked_at?: string; replaced?: boolean; type?: string; name?: string; program?: string; enrolment_id?: string; issued_at?: string; sha256?: string; batch?: string };

export default async function VerifyTokenPage({ params }: PageProps<"/verify/[token]">) {
  const { token } = await params;
  const clean = decodeURIComponent(token).trim().slice(0, 128);
  let r: Result = { valid: false };
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("verify_certificate", { p_token: clean });
    if (data && typeof data === "object" && !Array.isArray(data)) r = data as Result;
  } catch {
    r = { valid: false };
  }
  await logActivity("certificate.verify", "certificate", clean, { valid: r.valid, revoked: !!r.revoked }, { system: true });

  return (
    <PublicShell>
      <PublicHero image="/brand/ssu-campus.webp" title="Certificate verification" icon={ShieldCheck} />
      <div className="mx-auto max-w-2xl">
        <div className={`overflow-hidden rounded-3xl border-2 shadow-lg ${r.valid ? "border-green" : "border-destructive"}`}>
          <div className={`flex items-center gap-4 p-6 text-white ${r.valid ? "bg-green" : "bg-destructive"}`}>
            {r.valid ? <ShieldCheck className="h-12 w-12" /> : <ShieldX className="h-12 w-12" />}
            <div>
              <div className="font-display text-2xl font-semibold">{r.valid ? "Valid certificate" : r.revoked ? "Certificate revoked" : r.pending ? "Not yet issued" : "Not a valid certificate"}</div>
              <div className="text-sm text-white/85">{r.valid ? "This document was issued by Sri Sri University and has not been revoked." : r.revoked ? `This ${r.type ?? ""} certificate was revoked${r.revoked_at ? ` on ${fmtDate(r.revoked_at)}` : ""} and must not be relied on.${r.replaced ? " A corrected certificate has been issued to the holder." : ""}` : r.pending ? `This ${r.type ?? ""} certificate has been generated but not yet approved by the University, so it is not valid yet.` : "No certificate matches this token. Check the token and try again."}</div>
            </div>
          </div>
          <div className="relative bg-card p-6">
            <Image src="/brand/ssu-logo.png" alt="Sri Sri University seal" width={120} height={120} className="pointer-events-none absolute right-6 top-6 opacity-10" />
            {r.valid ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                {[
                  { icon: Award, k: "Document", v: titleCase(r.type) },
                  { icon: User, k: "Name", v: r.name },
                  { icon: GraduationCap, k: "Programme", v: `${r.program ?? ""}${r.batch ? ` · ${r.batch}` : ""}` },
                  { icon: IdCard, k: "Enrolment ID", v: r.enrolment_id },
                  { icon: CalendarDays, k: "Issued on", v: fmtDate(r.issued_at) },
                  { icon: Hash, k: "SHA-256", v: r.sha256 ? `${r.sha256.slice(0, 16)}…${r.sha256.slice(-8)}` : "—" },
                ].map((f) => (
                  <div key={f.k} className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green/10 text-green"><f.icon className="h-4 w-4" /></div>
                    <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{f.k}</dt><dd className="break-all text-sm font-semibold">{f.v || "—"}</dd></div>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="text-sm text-muted-foreground">Token checked: <code className="rounded bg-muted px-1 font-mono">{clean}</code></div>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <Button asChild variant="outline"><Link href="/verify">Verify another</Link></Button>
              {r.valid && r.sha256 ? <span className="self-center text-xs text-muted-foreground">Compare the hash with the one printed on the certificate.</span> : null}
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
