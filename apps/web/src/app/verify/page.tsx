import Image from "next/image";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ShieldCheck, Search, QrCode } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { QrScanner } from "./qr-scanner";

export const metadata: Metadata = { title: "Verify a certificate" };

async function goVerify(formData: FormData) {
  "use server";
  const raw = String(formData.get("token") ?? "").trim();
  const token = raw.includes("/verify/") ? raw.split("/verify/")[1].split(/[?#]/)[0] : raw;
  if (!token) redirect("/verify?error=1");
  redirect(`/verify/${encodeURIComponent(token)}`);
}

export default async function VerifyPage({ searchParams }: PageProps<"/verify">) {
  const sp = await searchParams;
  return (
    <PublicShell>
      <PublicHero image="/brand/ssu-campus.webp" title="Verify a certificate" subtitle="Every SSU Online degree, provisional certificate and marksheet carries a QR code and a unique token." icon={ShieldCheck} />
      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        <form action={goVerify} className="rounded-2xl border bg-card p-6 shadow-sm">
          <Field label="Verification token or URL" required hint="Printed under the QR code, e.g. 3f9a…c21e, or paste the full verify link."><Input name="token" placeholder="Paste token or https://…/verify/<token>" className="font-mono" required autoFocus /></Field>
          {sp.error ? <p className="mt-2 text-sm text-destructive">Enter a token.</p> : null}
          <Button type="submit" size="lg" className="mt-4"><Search /> Verify</Button>
          <div className="mt-6 grid grid-cols-3 gap-3 text-center text-xs text-muted-foreground">
            <div><ShieldCheck className="mx-auto mb-1 h-6 w-6 text-green" />SHA-256 hashed</div>
            <div><QrCode className="mx-auto mb-1 h-6 w-6 text-green" />QR on every PDF</div>
            <div><Image src="/brand/ssu-logo.png" alt="" width={24} height={24} className="mx-auto mb-1 rounded-full" />Issued by SSU CDOE</div>
          </div>
        </form>
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="mb-2 flex items-center gap-2 font-semibold"><QrCode className="h-5 w-5 text-primary" /> Scan with camera</div>
          <QrScanner />
        </div>
      </div>
    </PublicShell>
  );
}
