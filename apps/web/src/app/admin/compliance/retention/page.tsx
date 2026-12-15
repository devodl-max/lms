import { Lock, ShieldAlert, Search, Trash } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Section, EmptyState, StatCard, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/utils";
import { RetentionTable } from "../../_components/p2-retention-table";
import { ActionButton } from "../../_components/p2-client";
import { toggleLegalHold, runRetentionPurge } from "../../settings/actions";
import { ComplianceTabs } from "../tabs";

/** Retention rules (≥ 5 years for proctoring/exam data) and per-session legal hold. */
export default async function RetentionPage({ searchParams }: PageProps<"/admin/compliance/retention">) {
  await requireRole(["admin", "super_admin"]);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const admin = createAdminClient();
  let sessions = admin.from("proctoring_sessions").select("id, vendor, session_ref, retention_until, legal_hold, created_at, flags, exam_attempt_id").order("created_at", { ascending: false }).limit(50);
  if (q) sessions = sessions.or(`session_ref.ilike.%${q.replace(/[%,()]/g, "")}%,exam_attempt_id.eq.${/^[0-9a-f-]{36}$/i.test(q) ? q : "00000000-0000-0000-0000-000000000000"}`);
  const [{ data: rules }, { data: rows }, { count: held }, { count: total }] = await Promise.all([
    admin.from("data_retention").select("*").order("entity"),
    sessions,
    admin.from("proctoring_sessions").select("id", { count: "exact", head: true }).eq("legal_hold", true),
    admin.from("proctoring_sessions").select("id", { count: "exact", head: true }),
  ]);
  const earliest = (rows ?? []).map((r) => r.retention_until).sort()[0];

  return (
    <div>
      <PageHeader title="Retention & legal hold" subtitle="Proctored exam data is kept at least 5 years from the exam date. Legal hold blocks deletion indefinitely." icon={Lock}
        actions={<ActionButton variant="destructive" size="sm" icon={Trash} confirm="Run the retention purge now? Only rows past their retention date without legal hold are deleted." action={runRetentionPurge}>Run purge now</ActionButton>} />
      <ComplianceTabs active="/admin/compliance/retention" />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Proctoring sessions" value={total ?? 0} icon={Lock} />
        <StatCard label="On legal hold" value={held ?? 0} icon={ShieldAlert} tone="gold" />
        <StatCard label="Earliest purge date" value={earliest ? fmtDate(earliest) : "—"} icon={Trash} tone="muted" />
      </div>

      <Section title="Retention rules" description="UGC-mandated rules are locked to a 5-year minimum.">
        <RetentionTable rows={rules ?? []} />
      </Section>

      <Section title="Proctoring sessions" description="Search by session reference or exam attempt id, then set or clear a legal hold.">
        <form className="mb-3 flex gap-2">
          <Input name="q" defaultValue={q} placeholder="Session ref or attempt id" aria-label="Search proctoring sessions" className="max-w-sm" />
          <Button type="submit" variant="outline"><Search /> Search</Button>
        </form>
        {!rows?.length ? <EmptyState icon={Lock} title="No proctoring sessions found" /> : (
          <Table>
            <THead><TR><TH>Session</TH><TH>Vendor</TH><TH>Flags</TH><TH>Recorded</TH><TH>Retain until</TH><TH className="text-right">Legal hold</TH></TR></THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD className="font-mono text-xs">{r.session_ref ?? r.id.slice(0, 8)}<div className="text-[10px] text-muted-foreground">attempt {r.exam_attempt_id.slice(0, 8)}</div></TD>
                  <TD>{r.vendor}</TD>
                  <TD>{Array.isArray(r.flags) ? r.flags.length : 0}</TD>
                  <TD>{fmtDate(r.created_at)}</TD>
                  <TD>{fmtDate(r.retention_until)}</TD>
                  <TD className="text-right">
                    {r.legal_hold ? <Badge variant="gold" className="mr-2">Held</Badge> : null}
                    <ActionButton size="sm" variant={r.legal_hold ? "outline" : "secondary"} confirm={r.legal_hold ? "Clear the legal hold? The session becomes purgeable after its retention date." : undefined} action={toggleLegalHold.bind(null, r.id, !r.legal_hold)}>{r.legal_hold ? "Release" : "Hold"}</ActionButton>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Section>
    </div>
  );
}
