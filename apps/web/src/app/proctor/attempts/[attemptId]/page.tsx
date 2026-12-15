import { notFound } from "next/navigation";
import { Eye, Fingerprint, Globe, MonitorSmartphone, NotebookPen, ScanFace } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/utils";
import { summariseFlags } from "@/lib/exam/proctoring";
import { attemptEndsAt } from "@/lib/exam/time";
import { attemptCode, parseFlags, type DeviceInfo, type IdentityCheck, type ProctorNote } from "@/lib/exam/types";
import { PageHeader, Section, StatCard, EmptyState } from "@/components/ui/blocks";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FlagBadge, FlagTimeline, RetentionNote } from "../../_components/flags";
import { NoteButton, TerminateButton } from "../../_components/attempt-actions";

export const dynamic = "force-dynamic";

export default async function AttemptDetailPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  await requireRole("proctor");
  const admin = createAdminClient();
  const { data: a } = await admin
    .from("exam_attempts")
    .select("id, status, started_at, submitted_at, last_saved_at, ip, device_info, identity_check, flags, auto_score, exams(id, starts_at, ends_at, duration_minutes, grace_minutes, proctoring_config, subjects(code, name), exam_schedules(name)), proctoring_sessions(id, vendor, session_ref, video_ref, retention_until, legal_hold, proctor_notes, created_at)")
    .eq("id", attemptId)
    .maybeSingle();
  if (!a) notFound();
  const exam = a.exams as unknown as { id: string; starts_at: string; ends_at: string; duration_minutes: number; grace_minutes: number | null; proctoring_config: unknown; subjects: { code: string; name: string } | null; exam_schedules: { name: string } | null } | null;
  const psRaw = a.proctoring_sessions as unknown;
  const ps = (Array.isArray(psRaw) ? psRaw[0] : psRaw) as { id: string; vendor: string; session_ref: string | null; video_ref: string | null; retention_until: string; legal_hold: boolean; proctor_notes: unknown; created_at: string } | null;
  const flags = parseFlags(a.flags);
  const summary = summariseFlags(flags);
  const identity = (a.identity_check ?? {}) as IdentityCheck;
  const device = (a.device_info ?? {}) as DeviceInfo & Record<string, unknown>;
  const notes = (Array.isArray(ps?.proctor_notes) ? ps!.proctor_notes : []) as unknown as ProctorNote[];
  const code = attemptCode(a.id);

  const sign = async (ref?: string) => {
    if (!ref) return null;
    const { data } = await admin.storage.from("exam-media").createSignedUrl(ref.replace(/^exam-media\//, ""), 900);
    return data?.signedUrl ?? null;
  };
  const [photoUrl, idUrl] = await Promise.all([sign(identity.photo_ref), sign(identity.id_ref)]);
  const live = a.status === "in_progress";

  return (
    <div>
      <PageHeader
        title={`Attempt ${code}`}
        subtitle={`${exam?.subjects?.name ?? "Exam"} (${exam?.subjects?.code ?? ""}) · ${exam?.exam_schedules?.name ?? ""} · ${fmtDateTime(exam?.starts_at)}`}
        icon={Eye}
        crumbs={[{ label: "Proctor", href: "/proctor" }, { label: "Incidents", href: "/proctor/incidents" }, { label: code }]}
        actions={
          <>
            <NoteButton attemptId={a.id} size="default" />
            <TerminateButton attemptId={a.id} code={code} size="default" disabled={!live} />
          </>
        }
      />
      <div className="mb-4"><RetentionNote attemptId={a.id} retentionUntil={ps?.retention_until ?? null} legalHold={!!ps?.legal_hold} /></div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Status" value={<StatusBadge status={a.status} />} tone={live ? "green" : "muted"} hint={live ? `ends ${fmtDateTime(exam ? attemptEndsAt(exam, a.started_at) : null)}` : `submitted ${fmtDateTime(a.submitted_at)}`} />
        <StatCard label="Flags" value={<FlagBadge count={flags.length} bySeverity={summary.bySeverity} />} tone={summary.bySeverity.high ? "maroon" : "gold"} hint={`risk ${summary.riskScore} · ${summary.recommendation}`} />
        <StatCard label="Face match" value={identity.face_match_score !== undefined ? `${Math.round(identity.face_match_score * 100)}%` : "—"} icon={ScanFace} tone={identity.passed === false ? "maroon" : "green"} hint={identity.passed === false ? "below threshold" : identity.verified_at ? "verified at check-in" : "not verified"} />
        <StatCard label="Aadhaar" value={identity.aadhaar_verified ? "Verified" : "Not verified"} icon={Fingerprint} tone={identity.aadhaar_verified ? "green" : "muted"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="font-display">Flag timeline</CardTitle></CardHeader>
            <CardContent><FlagTimeline flags={flags} startedAt={a.started_at} /></CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle className="font-display flex items-center gap-2"><NotebookPen className="h-5 w-5 text-primary" /> Incident notes</CardTitle><Badge variant="muted">{notes.length}</Badge></CardHeader>
            <CardContent>
              {!notes.length ? (
                <EmptyState icon={NotebookPen} title="No notes yet" description="Add context for the examination cell: what you saw, when, and any warning given." className="py-8" />
              ) : (
                <ul className="space-y-2">
                  {notes.slice().reverse().map((n, i) => (
                    <li key={i} className="rounded-xl border bg-card p-3 text-sm">
                      <div className="mb-1 text-xs text-muted-foreground">{fmtDateTime(n.at)}{n.by_name ? ` · ${n.by_name}` : ""}</div>
                      <div className="whitespace-pre-wrap">{n.note}</div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <aside className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="font-display flex items-center gap-2"><ScanFace className="h-5 w-5 text-primary" /> Identity check</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Live photo</div>
                  {photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoUrl} alt="Identity capture" className="aspect-[4/3] w-full rounded-lg object-cover" />
                  ) : <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">none</div>}
                </div>
                <div>
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">ID document</div>
                  {idUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a href={idUrl} target="_blank" rel="noopener"><img src={idUrl} alt="ID document" className="aspect-[4/3] w-full rounded-lg object-cover" /></a>
                  ) : <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">none</div>}
                </div>
              </div>
              <dl className="space-y-1 text-sm">
                <Row k="Face-match" v={identity.face_match_score !== undefined ? `${Math.round(identity.face_match_score * 100)}% · ${identity.passed ? "passed" : "failed"} (threshold 70%)` : "—"} />
                <Row k="Liveness" v={identity.liveness_passed === undefined ? "—" : identity.liveness_passed ? "passed" : "failed"} />
                <Row k="Verified at" v={fmtDateTime(identity.verified_at)} />
                <Row k="Vendor" v={`${ps?.vendor ?? "mock"}${ps?.session_ref ? ` · ${ps.session_ref}` : ""}`} />
                <Row k="Recording" v={ps?.video_ref ?? (live ? "recording…" : "—")} />
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="font-display flex items-center gap-2"><MonitorSmartphone className="h-5 w-5 text-primary" /> Device &amp; network</CardTitle></CardHeader>
            <CardContent>
              <dl className="space-y-1 text-sm">
                <Row k="IP address" v={a.ip ?? "—"} icon={Globe} />
                <Row k="Fingerprint" v={device.fingerprint ? String(device.fingerprint).slice(0, 16) + "…" : "—"} />
                <Row k="Platform" v={String(device.platform ?? device.os ?? "—")} />
                <Row k="Browser" v={String(device.browser ?? (device.ua ? String(device.ua).split(" ").slice(-2).join(" ") : "—"))} />
                <Row k="Screen" v={device.screen && typeof device.screen === "object" ? `${(device.screen as { w: number }).w}×${(device.screen as { h: number }).h}` : String(device.screen ?? "—")} />
                <Row k="Camera / mic" v={`${device.camera ?? device.webcam ? "yes" : "no"} / ${device.mic ? "yes" : "no"}`} />
                <Row k="Timezone" v={String(device.timezone ?? "—")} />
                <Row k="Started" v={fmtDateTime(a.started_at)} />
                <Row k="Last autosave" v={fmtDateTime(a.last_saved_at)} />
                <Row k="Consent" v={device.consent_version ? `${String(device.consent_version)} · ${fmtDateTime(String(device.consent_at))}` : "—"} />
              </dl>
            </CardContent>
          </Card>
          <Section>
            <div className="text-xs text-muted-foreground">Student identity is shown only through the check-in photo and ID; names are not displayed to proctors.</div>
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Row({ k, v, icon: Icon }: { k: string; v: string; icon?: React.ElementType }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="flex items-center gap-1 text-muted-foreground">{Icon ? <Icon className="h-3.5 w-3.5" /> : null}{k}</dt>
      <dd className="break-all text-right font-medium">{v}</dd>
    </div>
  );
}
