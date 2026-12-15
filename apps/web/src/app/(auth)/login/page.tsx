import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { Logo, Tagline } from "@/components/brand/logo";
import { getBranding, BRAND_IMG, ADDRESS } from "@/lib/branding";
import { ADMISSIONS_ENABLED } from "@/lib/features";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/me";
  const tab = typeof sp.tab === "string" ? sp.tab : "student";
  const error = typeof sp.error === "string" ? sp.error : sp.reason === "idle" ? "idle" : undefined;
  const sent = sp.sent === "1";
  const email = typeof sp.email === "string" ? sp.email : undefined;
  const reset = sp.reset === "1";
  const { tagline } = await getBranding();

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Visual side */}
      <div className="relative hidden overflow-hidden ssu-gradient lg:block">
        <Image src={BRAND_IMG.building} alt="Sri Sri University iconic building" fill priority sizes="50vw" className="object-cover object-top opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-t from-maroon-dark via-maroon-dark/40 to-transparent" />
        <div className="relative flex h-full flex-col justify-between p-10 text-white">
          <Logo variant="light" size={56} tagline={tagline} />
          <div>
            <h1 className="font-display text-4xl font-semibold leading-tight">Your campus,<br />anywhere you are.</h1>
            <p className="mt-3 max-w-md text-white/85">One portal for the complete online degree journey: live classes, learning, proctored exams, results and your degree certificate.</p>
            <Tagline text={tagline} className="mt-6 block text-2xl text-gold-light" />
          </div>
          <div className="text-xs text-white/70">{ADDRESS}</div>
        </div>
      </div>

      {/* Form side */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden">
            <div className="relative mb-5 h-36 overflow-hidden rounded-2xl ssu-gradient"><Image src={BRAND_IMG.buildingWide} alt="" fill priority sizes="100vw" className="decorative object-cover" /></div>
            <Logo size={48} tagline={tagline} />
          </div>
          <h2 className="font-display text-2xl font-semibold">Sign in to SSU Online</h2>
          <p className="mb-6 text-sm text-muted-foreground">Sign in with your login ID (email) and password.</p>
          <LoginForm next={next} initialTab={tab} error={error} sent={sent} email={email} reset={reset} />
          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            {ADMISSIONS_ENABLED ? <Link href="/apply" className="font-semibold text-primary hover:underline">New applicant? Apply now →</Link> : <Link href="/forgot-password" className="font-semibold text-primary hover:underline">Forgot your password?</Link>}
            <span><Link href="/help" className="hover:underline">Help</Link> · <Link href="/privacy" className="hover:underline">Privacy</Link></span>
          </div>
        </div>
      </div>
    </div>
  );
}
