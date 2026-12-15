import Link from "next/link";
import { UserCog, Plus, KeyRound, ShieldCheck, ShieldOff, UserX, UserCheck, Link2, Pencil } from "lucide-react";
import { PageHeader, EmptyState, Table, THead, TBody, TR, TH, TD, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Input, Field, Select, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/primitives";
import { fmtDateTime, ROLE_LABEL, safeSearch } from "@/lib/utils";
import { adminCtx, pageRange, spStr } from "../_components/p2-lib";
import { ActionButton, ActionDialog, FilterBar, Pager } from "../_components/p2-client";
import { SecretActionDialog } from "../_components/p2-secret-dialog";
import { createStaffUser, updateRoles, setUserActive, forcePasswordReset, linkEntra } from "./actions";
import { ALL_ROLES, STAFF_ROLES } from "./constants";

function RoleChecks({ current, staffOnly, isSuper }: { current?: string[]; staffOnly?: boolean; isSuper: boolean }) {
  const roles = staffOnly ? [...STAFF_ROLES, ...(isSuper ? ["super_admin"] : [])] : [...ALL_ROLES];
  return (
    <div>
      <Label>Roles (multi-select)</Label>
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg border p-2">
        {roles.map((r) => (
          <label key={r} className="flex items-center gap-2 text-sm"><input type="checkbox" name="roles" value={r} defaultChecked={current?.includes(r)} disabled={r === "super_admin" && !isSuper} className="h-4 w-4 accent-[var(--ssu-maroon)]" />{ROLE_LABEL[r] ?? r}</label>
        ))}
      </div>
    </div>
  );
}

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  const sp = await searchParams;
  const { admin, user } = await adminCtx();
  const isSuper = user.roles.includes("super_admin");
  const q = safeSearch(spStr(sp, "q")); const role = spStr(sp, "role"); const active = spStr(sp, "active"); const provider = spStr(sp, "provider"); const mfa = spStr(sp, "mfa");
  const { page, pageSize, from, to } = pageRange(sp, 25);
  let query = admin.from("profiles").select("id, full_name, email, mobile, roles, identity_provider, mfa_enrolled, is_active, last_login_at, photo_url, address, created_at", { count: "exact" });
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,mobile.ilike.%${q}%`);
  if (role) query = query.contains("roles", [role as "admin"]);
  if (active) query = query.eq("is_active", active === "1");
  if (provider) query = query.eq("identity_provider", provider);
  if (mfa) query = query.eq("mfa_enrolled", mfa === "1");
  const { data: users, count } = await query.order("created_at", { ascending: false }).range(from, to);
  const { data: all } = await admin.from("profiles").select("roles, is_active, mfa_enrolled").limit(20000);
  const staff = (all ?? []).filter((p) => p.roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r) || r === "super_admin"));
  const staffNoMfa = staff.filter((p) => !p.mfa_enrolled).length;

  return (
    <div>
      <PageHeader title="Users & Roles" subtitle="Multi-role accounts, MFA status, SSO provider, activation and password resets. Impersonation is intentionally not supported." icon={UserCog}
        actions={<>
          <Button asChild variant="outline"><Link href="/admin/users/api-keys"><KeyRound /> API keys</Link></Button>
          <SecretActionDialog title="Create staff user" description="A temporary password is generated and emailed; MFA enrolment is enforced at first login." trigger={<Button variant="gold"><Plus /> New staff user</Button>} action={createStaffUser} submitLabel="Create user" secretLabel="Temporary password">
            <Field label="Full name" required><Input name="full_name" required /></Field>
            <Field label="Email" required><Input type="email" name="email" required /></Field>
            <Field label="Mobile"><Input name="mobile" placeholder="10-digit" /></Field>
            <RoleChecks staffOnly isSuper={isSuper} />
          </SecretActionDialog>
        </>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard label="Total users" value={all?.length ?? 0} icon={UserCog} />
        <StatCard label="Staff accounts" value={staff.length} tone="gold" />
        <StatCard label="Staff without MFA" value={staffNoMfa} icon={ShieldOff} tone={staffNoMfa ? "maroon" : "green"} />
        <StatCard label="Deactivated" value={(all ?? []).filter((p) => !p.is_active).length} tone="muted" />
      </div>
      <FilterBar>
        <Input name="q" placeholder="Name, email or mobile" defaultValue={q} className="w-56" aria-label="Search users" />
        <Select name="role" defaultValue={role} className="w-40" aria-label="Role"><option value="">All roles</option>{ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
        <Select name="provider" defaultValue={provider} className="w-32" aria-label="Provider"><option value="">Any provider</option><option value="email">Email</option><option value="google">Google</option><option value="entra">Entra ID</option></Select>
        <Select name="mfa" defaultValue={mfa} className="w-28" aria-label="MFA"><option value="">MFA any</option><option value="1">MFA on</option><option value="0">MFA off</option></Select>
        <Select name="active" defaultValue={active} className="w-32" aria-label="Active"><option value="">Any status</option><option value="1">Active</option><option value="0">Deactivated</option></Select>
      </FilterBar>
      {!users?.length ? <EmptyState icon={UserCog} title="No users match" /> : (
        <>
          <Table>
            <THead><TR><TH>User</TH><TH>Roles</TH><TH>Provider</TH><TH>MFA</TH><TH>Status</TH><TH>Last login</TH><TH className="text-right">Actions</TH></TR></THead>
            <TBody>
              {users.map((u) => {
                const entra = (u.address as { entra_upn?: string } | null)?.entra_upn;
                return (
                  <TR key={u.id}>
                    <TD><div className="flex items-center gap-3"><Avatar src={u.photo_url} name={u.full_name} size="sm" /><div><div className="font-medium">{u.full_name || "—"}</div><div className="text-xs text-muted-foreground">{u.email}{u.mobile ? ` · ${u.mobile}` : ""}</div></div></div></TD>
                    <TD><div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} variant={r === "super_admin" || r === "admin" ? "default" : r === "student" || r === "applicant" ? "muted" : "secondary"}>{ROLE_LABEL[r] ?? r}</Badge>)}</div></TD>
                    <TD className="text-xs">{u.identity_provider}{entra ? <div className="text-[10px] text-muted-foreground">{entra}</div> : null}</TD>
                    <TD>{u.mfa_enrolled ? <Badge variant="success"><ShieldCheck className="h-3 w-3" /> on</Badge> : <Badge variant="muted"><ShieldOff className="h-3 w-3" /> off</Badge>}</TD>
                    <TD>{u.is_active ? <Badge variant="success">active</Badge> : <Badge variant="destructive">deactivated</Badge>}</TD>
                    <TD className="text-xs">{u.last_login_at ? fmtDateTime(u.last_login_at) : "never"}</TD>
                    <TD className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        <ActionDialog title={`Roles — ${u.full_name}`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit roles"><Pencil /></Button>} action={updateRoles.bind(null, u.id)} submitLabel="Save roles">
                          <RoleChecks current={u.roles} isSuper={isSuper} />
                        </ActionDialog>
                        <SecretActionDialog title="Force password reset" description="Generates a recovery link (also emailed)." trigger={<Button size="icon-sm" variant="ghost" aria-label="Force password reset"><KeyRound /></Button>} action={forcePasswordReset.bind(null, u.id)} submitLabel="Generate link" secretLabel="Recovery link">
                          <p className="text-sm text-muted-foreground">Send a password recovery link to <b>{u.email}</b>?</p>
                        </SecretActionDialog>
                        <ActionDialog title="Link Entra ID (SSO)" description="Stores the user's Entra UPN on the profile and marks the identity provider as entra." trigger={<Button size="icon-sm" variant="ghost" aria-label="Link Entra ID"><Link2 /></Button>} action={linkEntra.bind(null, u.id)} submitLabel="Link">
                          <Field label="Entra UPN" required><Input type="email" name="upn" defaultValue={entra ?? u.email ?? ""} required /></Field>
                        </ActionDialog>
                        {u.is_active ? <ActionButton size="icon-sm" variant="ghost" aria-label="Deactivate" icon={UserX} confirm={`Deactivate ${u.full_name}? Sign-in will be blocked.`} action={setUserActive.bind(null, u.id, false)} /> : <ActionButton size="icon-sm" variant="ghost" aria-label="Reactivate" icon={UserCheck} action={setUserActive.bind(null, u.id, true)} />}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <Pager page={page} pageSize={pageSize} total={count ?? 0} />
        </>
      )}
    </div>
  );
}
