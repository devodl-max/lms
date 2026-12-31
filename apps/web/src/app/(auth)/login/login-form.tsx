"use client";
import * as React from "react";
import Link from "next/link";
import { useActionState } from "react";
import { KeyRound, Mail, Lock, ShieldCheck, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { Captcha } from "@/components/captcha";
import { ADMISSIONS_ENABLED } from "@/lib/features";
import { useKeepValuesSubmit } from "@/components/keep-values-submit";
import { passwordLogin, verifyMfa, emailOtpLogin, verifyEmailOtp, type LoginState } from "./actions";

/** Email + password form shared by the Student and Staff tabs (staff then get the TOTP challenge if enrolled). */
function PasswordForm({ next, intro, placeholder, action, state, pending, idLabel = "Email (login ID)" }: { next: string; intro: string; placeholder: string; idLabel?: string; action: (fd: FormData) => void; state: LoginState; pending: boolean }) {
  const [captcha, setCaptcha] = React.useState<string | null>(null);
  const onSubmit = useKeepValuesSubmit(action);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{intro}</p>
      <form onSubmit={onSubmit} className="space-y-3">
        <input type="hidden" name="captcha" value={captcha ?? ""} />
        <input type="hidden" name="next" value={next} />
        <Field label={idLabel}><div className="relative"><Mail className="absolute left-3 top-2.5 h-5 w-5 text-muted-foreground" /><Input name="email" type="text" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="username" required className="pl-10" placeholder={placeholder} /></div></Field>
        <Field label="Password"><div className="relative"><Lock className="pointer-events-none absolute left-3 top-2.5 z-10 h-5 w-5 text-muted-foreground" /><PasswordInput name="password" autoComplete="current-password" required className="pl-10" /></div></Field>
        <div className="-mt-1 text-right text-xs"><Link href="/forgot-password" className="font-semibold text-primary hover:underline">Forgot password?</Link></div>
        <Captcha onToken={setCaptcha} renew={state} />
        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending} disabled={!captcha}>Sign in</Button>
      </form>
    </div>
  );
}

export function LoginForm({ next, initialTab, error, sent, email, reset }: { next: string; initialTab: string; error?: string; sent?: boolean; email?: string; reset?: boolean }) {
  const [captcha, setCaptcha] = React.useState<string | null>(null);
  const [studentState, studentAction, studentPending] = useActionState<LoginState, FormData>(passwordLogin, {});
  const [staffState, staffAction, staffPending] = useActionState<LoginState, FormData>(passwordLogin, {});
  const [mfaState, mfaAction, mfaPending] = useActionState<LoginState, FormData>(verifyMfa, {});
  const mfa = mfaState.mfa ? mfaState : staffState.mfa ? staffState : studentState.mfa ? studentState : null;
  const tab = initialTab === "applicant" && !ADMISSIONS_ENABLED ? "student" : initialTab;

  const errorText: Record<string, string> = { captcha: "Please complete the CAPTCHA.", otp: "Could not send the sign-in code.", otp_invalid: "That code is invalid or expired.", domain: "Please sign in with your university email and password.", idle: "You were signed out after a period of inactivity. Please sign in again." };

  if (mfa) {
    return (
      <form action={mfaAction} className="space-y-4">
        <input type="hidden" name="factorId" value={mfa.factorId} />
        <input type="hidden" name="challengeId" value={mfa.challengeId} />
        <input type="hidden" name="next" value={next} />
        <div className="flex items-center gap-3 rounded-xl bg-sand p-3 text-sm">
          <ShieldCheck className="h-6 w-6 text-green" />
          <div>Two-factor authentication<br /><span className="text-xs text-muted-foreground">Enter the 6-digit code from your authenticator app.</span></div>
        </div>
        <Field label="Authenticator code" error={mfaState.error}>
          <Input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoFocus placeholder="123456" className="text-center text-xl tracking-[0.5em]" />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={mfaPending}><KeyRound /> Verify</Button>
      </form>
    );
  }

  return (
    <Tabs defaultValue={tab}>
      <TabsList className={ADMISSIONS_ENABLED ? "grid w-full grid-cols-3" : "grid w-full grid-cols-2"}>
        <TabsTrigger value="student">Student</TabsTrigger>
        <TabsTrigger value="staff">Staff</TabsTrigger>
        {ADMISSIONS_ENABLED ? <TabsTrigger value="applicant">Applicant</TabsTrigger> : null}
      </TabsList>

      {reset ? <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-green/10 px-3 py-2 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Password updated. Sign in with your new password.</p> : null}
      {error && errorText[error] ? <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errorText[error]}</p> : null}

      <TabsContent value="student">
        <PasswordForm next={next} intro="Use your university roll number (or the login email) and the password issued to you." idLabel="Roll number or email" placeholder="e.g. 1MSBBA2026XXXX or you@srisriuniversity.edu.in" action={studentAction} state={studentState} pending={studentPending} />
      </TabsContent>

      <TabsContent value="staff">
        <PasswordForm next={next} intro="Faculty, mentors, evaluators, proctors and admins. Two-factor authentication applies once you have set it up." placeholder="you@srisriuniversity.edu.in" action={staffAction} state={staffState} pending={staffPending} />
      </TabsContent>

      {ADMISSIONS_ENABLED ? (
        <TabsContent value="applicant" className="space-y-4">
          <p className="text-sm text-muted-foreground">Applicants and shortlisted candidates: sign in with a one-time code sent to your email.</p>
          {sent ? (
            <form action={verifyEmailOtp} className="space-y-3">
              <input type="hidden" name="email" value={email ?? ""} />
              <p className="rounded-lg bg-green/10 px-3 py-2 text-sm text-green">Code sent to <strong>{email}</strong>. Check your inbox (mock email adapter prints it in the server log).</p>
              <Field label="6-digit code"><Input name="token" inputMode="numeric" maxLength={8} className="text-center text-xl tracking-[0.4em]" autoFocus /></Field>
              <Button type="submit" size="lg" className="w-full">Verify &amp; continue</Button>
            </form>
          ) : (
            <form action={emailOtpLogin} className="space-y-3">
              <input type="hidden" name="captcha" value={captcha ?? ""} />
              <Field label="Email"><Input name="email" type="email" required placeholder="you@example.com" defaultValue={email} /></Field>
              <Captcha onToken={setCaptcha} />
              <Button type="submit" size="lg" className="w-full" variant="gold" disabled={!captcha}>Send sign-in code</Button>
            </form>
          )}
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
