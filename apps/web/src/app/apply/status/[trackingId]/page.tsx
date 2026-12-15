import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { CheckCircle2, AlertTriangle, ClipboardList } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { ApplicationTracker } from "@/components/apply/tracker";
import { cookies } from "next/headers";
import { TRACKING_COOKIE, canViewTracking, loadTracker } from "@/lib/apply";

export const metadata: Metadata = { title: "Application status" };

export default async function TrackerPage({ params, searchParams }: PageProps<"/apply/status/[trackingId]">) {
  const { trackingId } = await params;
  const sp = await searchParams;
  const data = await loadTracker(trackingId.toUpperCase());
  if (!data) redirect(`/apply/status?error=nomatch&tid=${encodeURIComponent(trackingId)}`);
  if (!(await canViewTracking(data.application.tracking_id, data.application))) redirect(`/apply/status?error=verify&tid=${encodeURIComponent(trackingId)}`);
  const submitted = sp.submitted === "1";
  const error = typeof sp.error === "string" ? sp.error : "";
  return (
    <PublicShell>
      <PublicHero title="Application status" subtitle="Every step of your admission, in one place. We notify you by SMS and email on each change." icon={ClipboardList} />
      {submitted ? <div className="mb-4 flex items-center gap-3 rounded-2xl border border-green/40 bg-green/10 p-4 text-sm"><CheckCircle2 className="h-6 w-6 shrink-0 text-green" /><div><strong>Application submitted.</strong> Keep your tracking ID <span className="font-mono font-bold">{data.application.tracking_id}</span> safe. A confirmation has been sent to your email and mobile.</div></div> : null}
      {error ? <div className="mb-4 flex items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" /> {error}</div> : null}
      <ApplicationTracker data={data} ownsDraft={(await cookies()).get(TRACKING_COOKIE)?.value === data.application.tracking_id} />
    </PublicShell>
  );
}
