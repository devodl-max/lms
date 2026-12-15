"use client";
import * as React from "react";
import { useActionState } from "react";
import { Mail, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Captcha } from "@/components/captcha";
import { useKeepValuesSubmit } from "@/components/keep-values-submit";
import { requestPasswordReset, type ForgotState } from "./actions";

export function ForgotForm() {
  const [captcha, setCaptcha] = React.useState<string | null>(null);
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestPasswordReset, {});
  const onSubmit = useKeepValuesSubmit(action);
  if (state.done) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl bg-green/10 p-4 text-sm text-green">
        <MailCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <span>If an account exists for that email, we have sent a password reset link. It expires in 1 hour. Check your inbox (in test mode the link is printed in the server log).</span>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="captcha" value={captcha ?? ""} />
      <Field label="Email (login ID)"><div className="relative"><Mail className="absolute left-3 top-2.5 h-5 w-5 text-muted-foreground" /><Input name="email" type="email" autoComplete="username" required className="pl-10" placeholder="you@srisriuniversity.edu.in" /></div></Field>
      <Captcha onToken={setCaptcha} />
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" size="lg" className="w-full" loading={pending} disabled={!captcha}>Send reset link</Button>
    </form>
  );
}
