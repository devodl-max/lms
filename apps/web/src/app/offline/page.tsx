import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff, RotateCcw } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

/** Shown by the service worker when there is no connection. Static, so it is always in the cache. */
export default function OfflinePage() {
  return (
    <main id="main" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <Logo size={56} />
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gold/20 text-ink"><WifiOff className="h-8 w-8" /></div>
      <h1 className="font-display text-2xl font-semibold">You are offline</h1>
      <p className="max-w-md text-sm text-muted-foreground">Check your mobile data or Wi-Fi. Exam answers are kept on this device and sync when you reconnect. Your personal pages are not stored offline for your privacy.</p>
      <div className="flex gap-2">
        <a href="" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"><RotateCcw className="h-4 w-4" /> Try again</a>
        <Link href="/help" className="inline-flex items-center rounded-lg border px-4 py-2 text-sm font-semibold">Help</Link>
      </div>
    </main>
  );
}
