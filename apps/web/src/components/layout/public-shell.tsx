import * as React from "react";
import { ThemeSwitch } from "@/components/theme-switch";
import Image from "next/image";
import Link from "next/link";
import { GraduationCap, LogOut, UserCircle2 } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getBranding, BRAND_IMG, ADDRESS } from "@/lib/branding";
import { ADMISSIONS_ENABLED, applyHref } from "@/lib/features";

/**
 * Simple header + footer for public pages (apply, help, policies, verify, status) and the applicant portal.
 * Server component; pass `user` to show the signed-in applicant with a sign-out button.
 */
export async function PublicShell({ children, user, wide, className }: { children: React.ReactNode; user?: { name: string; email: string | null } | null; wide?: boolean; className?: string }) {
  const { tagline, helpdesk } = await getBranding();
  const nav = [
    ...(ADMISSIONS_ENABLED ? [{ href: "/apply", label: "Programmes" }] : [{ href: "/#programs", label: "Programmes" }]),
    { href: "/about", label: "About" },
    ...(ADMISSIONS_ENABLED ? [{ href: "/apply/status", label: "Track application" }] : []),
    { href: "/help", label: "Help" },
    { href: "/verify", label: "Verify certificate" },
  ];
  const apply = applyHref();
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <a href="#main" className="sr-only z-[200] rounded-lg bg-card px-4 py-2 font-semibold text-foreground shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to main content</a>
      <header className="sticky top-0 z-30 border-b bg-cream/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Logo size={42} tagline={tagline} />
          <nav className="hidden items-center gap-5 text-sm font-medium md:flex" aria-label="Public navigation">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-primary">{n.label}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link href={ADMISSIONS_ENABLED ? "/applicant" : "/me"} className="hidden items-center gap-2 rounded-full bg-sand px-3 py-1.5 text-xs font-semibold text-maroon sm:inline-flex"><UserCircle2 className="h-4 w-4" /> {user.name || user.email}</Link>
                <form action="/auth/signout" method="post">
                  <Button type="submit" variant="outline" size="sm" aria-label="Sign out"><LogOut /> <span className="hidden sm:inline">Sign out</span></Button>
                </form>
              </>
            ) : (
              <>
                <Button asChild variant="outline" size="sm"><Link href="/login">Sign in</Link></Button>
                {apply ? <Button asChild variant="gold" size="sm"><Link href={apply}>Apply</Link></Button> : null}
              </>
            )}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={cn("mx-auto w-full flex-1 px-4 py-6 outline-none md:py-8", wide ? "max-w-7xl" : "max-w-6xl", className)}>{children}</main>
      <footer className="ssu-gradient text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-3">
          <div>
            <Logo variant="light" size={44} tagline={tagline} />
            <p className="mt-3 text-sm text-white/75">Centre for Distance &amp; Online Education (CDOE), Sri Sri University, {ADDRESS}.</p>
            <p className="mt-2 text-sm text-white/75">{helpdesk.email ?? "odl-support@srisriuniversity.edu.in"}{helpdesk.phone ? <> · {helpdesk.phone}</> : null}</p>
          </div>
          <div className="text-sm">
            <div className="mb-2 font-semibold text-gold-light">Quick links</div>
            <ul className="space-y-1 text-white/80">
              {apply ? <li><Link href={apply}>Apply online</Link></li> : <li><Link href="/login">Student login</Link></li>}
              <li><Link href="/about/founder">Our founder</Link></li>
              {ADMISSIONS_ENABLED ? <li><Link href="/apply/status">Track application</Link></li> : <li><Link href="/forgot-password">Forgot password</Link></li>}
              <li><Link href="/help">Help &amp; study flow</Link></li>
              <li><Link href="/sitemap">Site map</Link></li>
              <li><Link href="/status">System status</Link></li>
            </ul>
          </div>
          <div className="text-sm">
            <div className="mb-2 font-semibold text-gold-light">Policies</div>
            <ul className="space-y-1 text-white/80">
              <li><Link href="/privacy">Privacy policy</Link></li>
              <li><Link href="/server-location">Server location &amp; data residency</Link></li>
              <li><Link href="/policies">All compliance documents</Link></li>
              <li><Link href="/verify">Verify a certificate</Link></li>
            </ul>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-white/10 py-4 text-center text-xs text-white/75"><span><GraduationCap className="mr-1 inline h-4 w-4" /> © {new Date().getFullYear()} Sri Sri University · <span className="font-display italic">{tagline}</span></span><ThemeSwitch className="border-white/20 bg-white/10 [&_button[aria-checked=false]]:text-white/85" /></div>
      </footer>
    </div>
  );
}

/** Hero banner used at the top of public pages. */
export function PublicHero({ title, subtitle, icon: Icon, children, className, image = BRAND_IMG.buildingWide }: { title: string; subtitle?: string; icon?: React.ComponentType<{ className?: string }>; children?: React.ReactNode; className?: string; image?: string | null }) {
  return (
    <div className={cn("relative mb-6 overflow-hidden rounded-2xl ssu-gradient p-6 text-white md:p-8", className)}>
      {image ? <Image src={image} alt="" fill sizes="(max-width:768px) 100vw, 1152px" className="decorative object-cover object-[center_30%] opacity-35" /> : <div className="absolute inset-0 ssu-pattern opacity-60" />}
      <div className="absolute inset-0 bg-gradient-to-r from-maroon-dark/85 via-maroon-dark/55 to-transparent" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {Icon ? <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30"><Icon className="h-6 w-6 text-gold-light" /></div> : null}
          <div>
            <h1 className="font-display text-2xl font-semibold md:text-3xl">{title}</h1>
            {subtitle ? <p className="mt-1 max-w-2xl text-sm text-white/80">{subtitle}</p> : null}
          </div>
        </div>
        {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
      </div>
      <div className="absolute bottom-0 left-0 right-0 ssu-gold-line" />
    </div>
  );
}
