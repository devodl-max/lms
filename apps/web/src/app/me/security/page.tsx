import { ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { MfaEnrol, SessionsList } from "./mfa-enrol";
import { ChangePasswordForm } from "@/app/(auth)/reset-password/password-forms";

export default async function SecurityPage({ searchParams }: PageProps<"/me/security">) {
  const user = await requireUser();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verified = factors?.totp?.filter((f) => f.status === "verified") ?? [];
  const staff = user.roles.some((r) => ["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor"].includes(r));
  const { data: logins } = await supabase.from("activity_logs").select("created_at, ip, user_agent, action").eq("user_id", user.id).in("action", ["login", "logout"]).order("created_at", { ascending: false }).limit(10);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Security & two-factor authentication" subtitle={staff ? "TOTP MFA is mandatory for all staff accounts." : "Protect your account with an authenticator app."} icon={ShieldCheck} />
      {sp.enrol && staff && verified.length === 0 ? <div className="mb-4 rounded-xl border border-gold bg-gold/15 px-4 py-3 text-sm">Set up two-factor authentication to continue to your workspace.</div> : null}
      <Card className="mb-6">
        <CardHeader><CardTitle>Change password</CardTitle><CardDescription>Your login ID is {user.email}. Forgotten it? Use “Forgot password?” on the sign-in page.</CardDescription></CardHeader>
        <CardContent><ChangePasswordForm /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Authenticator app (TOTP)</CardTitle><CardDescription>Google Authenticator, Microsoft Authenticator, Authy or any TOTP app.</CardDescription></CardHeader>
        <CardContent><MfaEnrol verified={verified.map((f) => ({ id: f.id, name: f.friendly_name ?? "Authenticator", created_at: f.created_at }))} mandatory={staff} /></CardContent>
      </Card>
      <Card className="mt-6">
        <CardHeader><CardTitle>Recent sign-ins</CardTitle><CardDescription>IP and device of your last sign-ins. Report anything unfamiliar to support.</CardDescription></CardHeader>
        <CardContent><SessionsList rows={logins ?? []} /></CardContent>
      </Card>
    </div>
  );
}
