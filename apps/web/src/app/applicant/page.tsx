import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ClipboardList, FileText, AlertTriangle, LayoutDashboard } from "lucide-react";
import { PublicHero } from "@/components/layout/public-shell";
import { EmptyState } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { ApplicationTracker } from "@/components/apply/tracker";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { loadTracker } from "@/lib/apply";

export const metadata: Metadata = { title: "My application" };

export default async function ApplicantPortal({ searchParams }: PageProps<"/applicant">) {
  const user = await requireUser();
  const sp = await searchParams;
  const admin = createAdminClient();
  const email = user.email?.toLowerCase();
  const { data: apps } = await admin.from("applications").select("tracking_id, status, created_at").or(`user_id.eq.${user.id}${email ? `,email.eq.${email}` : ""}`).neq("status", "DRAFT").order("created_at", { ascending: false }).limit(5);
  const latest = apps?.[0];
  if (!latest) {
    if (user.roles.includes("student")) redirect("/student");
    return (
      <>
        <PublicHero title="My application" icon={ClipboardList} />
        <EmptyState icon={FileText} title="No application linked to this account" description={`We could not find an application for ${user.email}. Start one, or look up an existing application with its tracking ID.`} action={<div className="flex gap-2"><Button asChild><Link href="/apply">Apply now</Link></Button><Button asChild variant="outline"><Link href="/apply/status">Track by ID</Link></Button></div>} />
      </>
    );
  }
  const data = await loadTracker(latest.tracking_id);
  if (!data) redirect("/apply/status");
  const error = typeof sp.error === "string" ? sp.error : "";
  return (
    <>
      <PublicHero title={`Welcome, ${user.full_name || "applicant"}`} subtitle="Your admission at a glance. We notify you by SMS, email and here on every change." icon={ClipboardList}>
        {data.enrolment ? <Button asChild variant="gold"><Link href="/student"><LayoutDashboard /> Student dashboard</Link></Button> : null}
      </PublicHero>
      {error ? <div className="mb-4 flex items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" /> {error}</div> : null}
      <ApplicationTracker data={data} portal />
      {apps && apps.length > 1 ? (
        <div className="mt-6 text-sm text-muted-foreground">Other applications: {apps.slice(1).map((a) => <Link key={a.tracking_id} href={`/apply/status/${a.tracking_id}`} className="ml-2 font-mono text-primary underline">{a.tracking_id}</Link>)}</div>
      ) : null}
    </>
  );
}
