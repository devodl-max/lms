"use client";
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Inline error for student pages: the sidebar stays, so the learner can retry or move elsewhere. */
export default function StudentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" data-testid="student-error" className="ssu-card mx-auto mt-6 max-w-lg p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"><AlertTriangle className="h-6 w-6" /></div>
      <h1 className="mt-3 font-display text-xl font-semibold">This section could not load</h1>
      <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again. Your work is saved.</p>
      {error.digest ? <code className="mt-3 inline-block rounded bg-muted px-2 py-1 text-xs">Ref: {error.digest}</code> : null}
      <div className="mt-4 flex justify-center gap-2">
        <Button onClick={reset}><RotateCcw /> Try again</Button>
        <Button asChild variant="outline"><Link href="/helpcenter?tab=new"><LifeBuoy /> Get help</Link></Button>
      </div>
    </div>
  );
}
