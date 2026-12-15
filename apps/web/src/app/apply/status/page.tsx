import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Search, Mail, FileText, RotateCcw } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { lookupApplication } from "./actions";

export const metadata: Metadata = { title: "Track your application" };

export default async function StatusLookupPage({ searchParams }: PageProps<"/apply/status">) {
  const sp = await searchParams;
  // Signed-in applicants go straight to their portal.
  const user = await getSessionUser();
  if (user) {
    const admin = createAdminClient();
    const { data } = await admin.from("applications").select("id").or(`user_id.eq.${user.id}${user.email ? `,email.eq.${user.email.toLowerCase()}` : ""}`).limit(1).maybeSingle();
    if (data) redirect("/applicant");
  }
  const tid = typeof sp.tid === "string" ? sp.tid : "";
  const error = typeof sp.error === "string" ? sp.error : "";
  const errorText: Record<string, string> = { format: "Tracking IDs look like SSU-26-AB12CD34.", nomatch: "No application matches that tracking ID and email/mobile.", verify: "Please verify your identity to view this application." };

  return (
    <PublicShell>
      <PublicHero title="Track your application" subtitle="Enter your tracking ID and the email or mobile you applied with." icon={Search} />
      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        <form action={lookupApplication} className="rounded-2xl border bg-card p-6 shadow-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tracking ID" required><Input name="trackingId" defaultValue={tid} placeholder="SSU-26-AB12CD34" className="font-mono uppercase" required autoFocus /></Field>
            <Field label="Registered email or mobile" required><Input name="contact" placeholder="you@example.com or 98765 43210" required /></Field>
          </div>
          {error && errorText[error] ? <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errorText[error]}</p> : null}
          <Button type="submit" size="lg" className="mt-5 w-full sm:w-auto"><Search /> Show status</Button>
        </form>
        <div className="space-y-3">
          <Link href="/apply/resume" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted/40"><RotateCcw className="h-6 w-6 text-primary" /><div><div className="font-semibold">Resume a draft</div><div className="text-xs text-muted-foreground">Continue an unfinished application</div></div></Link>
          <Link href="/apply" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted/40"><FileText className="h-6 w-6 text-primary" /><div><div className="font-semibold">Start a new application</div><div className="text-xs text-muted-foreground">Choose a programme</div></div></Link>
          <Link href="/login?tab=applicant" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted/40"><Mail className="h-6 w-6 text-primary" /><div><div className="font-semibold">Applicant sign-in</div><div className="text-xs text-muted-foreground">One-time code to your email</div></div></Link>
        </div>
      </div>
    </PublicShell>
  );
}
