"use client";
import * as React from "react";
import { useActionState } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useKeepValuesSubmit } from "@/components/keep-values-submit";
import { setNewPassword, changePassword, type PasswordState } from "./actions";

const HINT = "At least 8 characters, with a letter and a digit.";

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(setNewPassword, {});
  const onSubmit = useKeepValuesSubmit(action);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field label="New password" hint={HINT}><PasswordInput name="password" autoComplete="new-password" required minLength={8} autoFocus /></Field>
      <Field label="Confirm new password"><PasswordInput name="confirm" autoComplete="new-password" required minLength={8} /></Field>
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" size="lg" className="w-full" loading={pending}><KeyRound /> Save new password</Button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});
  const formRef = React.useRef<HTMLFormElement>(null);
  const onSubmit = useKeepValuesSubmit(action);
  React.useEffect(() => { if (state.ok) formRef.current?.reset(); }, [state]);
  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-3">
      <Field label="Current password"><PasswordInput name="current" autoComplete="current-password" required /></Field>
      <Field label="New password" hint={HINT}><PasswordInput name="password" autoComplete="new-password" required minLength={8} /></Field>
      <Field label="Confirm new password"><PasswordInput name="confirm" autoComplete="new-password" required minLength={8} /></Field>
      <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}><KeyRound /> Change password</Button>
        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
        {state.ok ? <p role="status" className="flex items-center gap-1 text-sm text-green"><CheckCircle2 className="h-4 w-4" /> Password changed.</p> : null}
      </div>
    </form>
  );
}
