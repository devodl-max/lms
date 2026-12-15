import { UserCircle2, Download } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Field, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/primitives";
import { ROLE_LABEL } from "@/lib/utils";
import { updateProfile } from "./actions";

export default async function ProfilePage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: p } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  const { data: enr } = await supabase.from("enrolments").select("enrolment_id, current_semester, status, programs(name, code), batches(intake_label)").eq("student_id", user.id).maybeSingle();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="My profile" subtitle="Academic, demographic and contact details." icon={UserCircle2} />
      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 pt-5">
          <Avatar src={p?.photo_url} name={p?.full_name} size="xl" />
          <div className="min-w-0 flex-1">
            <div className="font-display text-xl font-semibold">{p?.full_name}</div>
            <div className="text-sm text-muted-foreground">{p?.email}</div>
            <div className="mt-2 flex flex-wrap gap-1">{p?.roles.map((r) => <Badge key={r} variant="secondary">{ROLE_LABEL[r] ?? r}</Badge>)}{p?.aadhaar_verified ? <Badge variant="success">Aadhaar verified</Badge> : null}{p?.mfa_enrolled ? <Badge variant="success">MFA on</Badge> : null}</div>
          </div>
          {enr ? (
            <div className="rounded-xl bg-sand px-4 py-3 text-sm">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Enrolment</div>
              <div className="font-mono font-semibold">{enr.enrolment_id}</div>
              <div className="text-xs">{(enr.programs as { name: string } | null)?.name} · {(enr.batches as { intake_label: string } | null)?.intake_label} · Sem {enr.current_semester}</div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader><CardTitle>Contact & demographics</CardTitle><CardDescription>Used for ID cards, certificates and notifications.</CardDescription></CardHeader>
        <CardContent>
          <form action={updateProfile} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" required><Input name="full_name" defaultValue={p?.full_name} required /></Field>
            <Field label="Mobile"><Input name="mobile" defaultValue={p?.mobile ?? ""} placeholder="+91" /></Field>
            <Field label="Date of birth" hint={enr ? "Locked after enrolment — ask the OL Cell to correct it" : undefined}><Input name="dob" type="date" defaultValue={p?.dob ?? ""} disabled={!!enr} /></Field>
            <Field label="Gender"><Select name="gender" defaultValue={p?.gender ?? ""}><option value="">—</option><option>Female</option><option>Male</option><option>Other</option></Select></Field>
            <Field label="Category" hint={enr ? "Locked after enrolment" : undefined}><Select name="category" defaultValue={p?.category ?? ""} disabled={!!enr}><option value="">—</option><option>General</option><option>OBC</option><option>SC</option><option>ST</option><option>EWS</option></Select></Field>
            <Field label="Photo URL"><Input name="photo_url" defaultValue={p?.photo_url ?? ""} /></Field>
            <Field label="Address" className="sm:col-span-2"><Input name="address" defaultValue={(p?.address as { line?: string } | null)?.line ?? ""} /></Field>
            <div className="sm:col-span-2 flex items-center justify-between">
              <Button type="submit">Save changes</Button>
              <Button asChild variant="outline"><a href="/api/me/export"><Download /> Download my data</a></Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
