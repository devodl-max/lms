import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { getBranding } from "@/lib/branding";

/** Centered card used by the password pages (same brand frame as the login form side). */
export async function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { tagline } = await getBranding();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-6"><Logo size={48} tagline={tagline} /></div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <h1 className="font-display text-2xl font-semibold">{title}</h1>
          {subtitle ? <p className="mb-5 mt-1 text-sm text-muted-foreground">{subtitle}</p> : <div className="mb-5" />}
          {children}
        </div>
        <div className="mt-6 flex justify-between text-xs text-muted-foreground">
          <Link href="/login" className="font-semibold text-primary hover:underline">← Back to sign in</Link>
          <span><Link href="/help" className="hover:underline">Help</Link> · <Link href="/privacy" className="hover:underline">Privacy</Link></span>
        </div>
      </div>
    </div>
  );
}
