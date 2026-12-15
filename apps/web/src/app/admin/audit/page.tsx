import { Eye, LogIn, ShieldAlert, Download, FileText, Globe, Users } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard, Section } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogTrigger, DialogContent } from "@/components/ui/primitives";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/utils";
import { adminCtx, pageRange, profilesMap, spStr } from "../_components/p2-lib";
import { FilterBar, Pager, JsonBlock } from "../_components/p2-client";
import { HBars } from "../_components/p2-charts";

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const userQ = spStr(sp, "user"); const role = spStr(sp, "role"); const action = spStr(sp, "action"); const entity = spStr(sp, "entity"); const ip = spStr(sp, "ip"); const from = spStr(sp, "from"); const to = spStr(sp, "to");
  const { page, pageSize, from: f0, to: t0 } = pageRange(sp, 50);
  let q = admin.from("activity_logs").select("*", { count: "exact" }).order("created_at", { ascending: false });
  if (userQ) {
    const { data: ps } = await admin.from("profiles").select("id").or(`full_name.ilike.%${userQ}%,email.ilike.%${userQ}%`).limit(200);
    q = q.in("user_id", (ps ?? []).map((p) => p.id).concat(["00000000-0000-0000-0000-000000000000"]));
  }
  if (role) q = q.ilike("role", `%${role}%`);
  if (action) q = q.ilike("action", `${action}%`);
  if (entity) q = q.eq("entity_type", entity);
  if (ip) q = q.eq("ip", ip);
  if (from) q = q.gte("created_at", from);
  if (to) q = q.lte("created_at", to + "T23:59:59");
  const { data: logs, count } = await q.range(f0, t0);
  const profiles = await profilesMap(admin, (logs ?? []).map((l) => l.user_id));

  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const since = dayStart.toISOString();
  const [{ count: logins }, { count: failed }, { count: downloads }, { count: examEvents }, { data: today }] = await Promise.all([
    admin.from("activity_logs").select("id", { count: "exact", head: true }).ilike("action", "auth.login%").gte("created_at", since),
    admin.from("activity_logs").select("id", { count: "exact", head: true }).or("action.ilike.auth.login_failed%,action.ilike.auth.failed%,action.ilike.%login.fail%").gte("created_at", since),
    admin.from("activity_logs").select("id", { count: "exact", head: true }).ilike("action", "%download%").gte("created_at", since),
    admin.from("activity_logs").select("id", { count: "exact", head: true }).ilike("action", "exam.%").gte("created_at", since),
    admin.from("activity_logs").select("user_id, ip").gte("created_at", since).limit(10000),
  ]);
  const ipCount = new Map<string, number>(); const userIps = new Map<string, Set<string>>();
  (today ?? []).forEach((r) => { if (r.ip) ipCount.set(r.ip, (ipCount.get(r.ip) ?? 0) + 1); if (r.user_id && r.ip) { const s = userIps.get(r.user_id) ?? new Set<string>(); s.add(r.ip); userIps.set(r.user_id, s); } });
  const topIps = Array.from(ipCount.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value }));
  const multiIp = Array.from(userIps.entries()).filter(([, s]) => s.size > 1).slice(0, 20);
  const multiProfiles = await profilesMap(admin, multiIp.map(([u]) => u));
  const { data: entities } = await admin.from("activity_logs").select("entity_type").not("entity_type", "is", null).gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(5000);
  const entityTypes = Array.from(new Set((entities ?? []).map((e) => e.entity_type!))).sort();
  const exportQs = new URLSearchParams(Object.entries({ user: userQ, role, action, entity, ip, from, to }).filter(([, v]) => !!v)).toString();

  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every login, content access, download, exam event, grading and admin change with IP, user agent and device fingerprint. Retained per the data-retention policy." icon={Eye}
        actions={<Button asChild variant="gold"><a href={`/api/admin/audit/export?${exportQs}`}><Download /> Export CSV</a></Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Logins today" value={logins ?? 0} icon={LogIn} tone="green" />
        <StatCard label="Failed logins today" value={failed ?? 0} icon={ShieldAlert} tone={failed ? "maroon" : "muted"} />
        <StatCard label="Downloads today" value={downloads ?? 0} icon={FileText} tone="gold" />
        <StatCard label="Exam events today" value={examEvents ?? 0} icon={Eye} />
      </div>
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle className="flex items-center gap-2"><Globe className="h-4 w-4" /> Top IPs today</CardTitle><CardDescription>Events per source IP (x-forwarded-for)</CardDescription></CardHeader><CardContent><HBars data={topIps} height={200} valueLabel="Events" /></CardContent></Card>
        <Card><CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-4 w-4" /> Users on more than one IP today</CardTitle><CardDescription>Possible account sharing or mobile/desktop switching</CardDescription></CardHeader>
          <CardContent>{!multiIp.length ? <p className="text-sm text-muted-foreground">None detected today.</p> : <ul className="space-y-1 text-sm">{multiIp.map(([u, s]) => <li key={u} className="flex items-center justify-between rounded-lg border px-3 py-1.5"><span>{multiProfiles.get(u)?.full_name ?? u.slice(0, 8)} <span className="text-xs text-muted-foreground">{multiProfiles.get(u)?.email}</span></span><span className="font-mono text-xs">{Array.from(s).join(", ")}</span></li>)}</ul>}</CardContent></Card>
      </div>
      <FilterBar>
        <Input name="user" placeholder="User name / email" defaultValue={userQ} className="w-44" aria-label="User" />
        <Input name="role" placeholder="Role" defaultValue={role} className="w-28" aria-label="Role" />
        <Input name="action" placeholder="Action prefix (e.g. exam.)" defaultValue={action} className="w-44" aria-label="Action prefix" />
        <Select name="entity" defaultValue={entity} className="w-40" aria-label="Entity type"><option value="">Any entity</option>{entityTypes.map((e) => <option key={e} value={e}>{e}</option>)}</Select>
        <Input name="ip" placeholder="IP" defaultValue={ip} className="w-32" aria-label="IP" />
        <Input type="date" name="from" defaultValue={from} className="w-36" aria-label="From" />
        <Input type="date" name="to" defaultValue={to} className="w-36" aria-label="To" />
      </FilterBar>
      <Section title={`${count ?? 0} events`}>
        {!logs?.length ? <EmptyState icon={Eye} title="No events match" /> : (
          <>
            <Table>
              <THead><TR><TH>Time</TH><TH>User</TH><TH>Role</TH><TH>Action</TH><TH>Entity</TH><TH>IP</TH><TH className="text-right">Detail</TH></TR></THead>
              <TBody>
                {logs.map((l) => (
                  <TR key={l.id}>
                    <TD className="whitespace-nowrap text-xs">{fmtDateTime(l.created_at)}</TD>
                    <TD className="text-xs">{l.user_id ? (profiles.get(l.user_id)?.full_name ?? l.user_id.slice(0, 8)) : <span className="text-muted-foreground">system</span>}</TD>
                    <TD><Badge variant="muted">{l.role ?? "—"}</Badge></TD>
                    <TD className="font-mono text-xs">{l.action}</TD>
                    <TD className="text-xs">{l.entity_type}{l.entity_id ? <span className="text-muted-foreground"> · {String(l.entity_id).slice(0, 12)}</span> : null}</TD>
                    <TD className="font-mono text-xs">{l.ip ?? "—"}</TD>
                    <TD className="text-right">
                      <Dialog>
                        <DialogTrigger asChild><Button size="sm" variant="ghost">View</Button></DialogTrigger>
                        <DialogContent title={l.action} description={fmtDateTime(l.created_at)} wide>
                          <div className="grid gap-2 text-sm sm:grid-cols-2">
                            <div><div className="text-xs text-muted-foreground">User</div>{l.user_id ? `${profiles.get(l.user_id)?.full_name ?? ""} (${profiles.get(l.user_id)?.email ?? l.user_id})` : "system"}</div>
                            <div><div className="text-xs text-muted-foreground">Role</div>{l.role ?? "—"}</div>
                            <div><div className="text-xs text-muted-foreground">Entity</div>{l.entity_type ?? "—"} {l.entity_id}</div>
                            <div><div className="text-xs text-muted-foreground">IP</div><span className="font-mono">{l.ip ?? "—"}</span></div>
                            <div className="sm:col-span-2"><div className="text-xs text-muted-foreground">User agent</div><span className="break-all text-xs">{l.user_agent ?? "—"}</span></div>
                            <div className="sm:col-span-2"><div className="text-xs text-muted-foreground">Device fingerprint</div><span className="break-all font-mono text-xs">{l.device_fingerprint || "—"}</span></div>
                          </div>
                          <div><div className="mb-1 text-xs text-muted-foreground">Meta</div><JsonBlock value={l.meta} /></div>
                        </DialogContent>
                      </Dialog>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pager page={page} pageSize={pageSize} total={count ?? 0} />
          </>
        )}
      </Section>
    </div>
  );
}
