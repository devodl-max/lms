"use client";
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream p-6 text-center">
      <Logo size={56} />
      <div className="mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive"><AlertTriangle className="h-8 w-8" /></div>
      <h1 className="mt-4 font-display text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">The page could not be loaded. Try again, or go back to your dashboard. If the problem continues, raise a support ticket and quote the reference below.</p>
      {error.digest ? <code className="mt-3 rounded bg-muted px-2 py-1 text-xs">Ref: {error.digest}</code> : null}
      <div className="mt-6 flex gap-2">
        <Button onClick={reset}><RotateCcw /> Try again</Button>
        <Button asChild variant="outline"><Link href="/me"><Home /> Dashboard</Link></Button>
      </div>
    </div>
  );
}
