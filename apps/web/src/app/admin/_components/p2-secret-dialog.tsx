"use client";
import * as React from "react";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { ActionDialog, SecretReveal, type ActionResult } from "./p2-client";

/**
 * ActionDialog variant for actions that return a one-time secret in `data.secret`
 * (API keys, temp passwords, recovery links). Shows it once after success.
 */
export function SecretActionDialog(props: Omit<React.ComponentProps<typeof ActionDialog>, "onSuccess"> & { secretLabel?: string; secretHint?: string }) {
  const [secret, setSecret] = React.useState<{ value: string; extra?: string } | null>(null);
  return (
    <>
      <ActionDialog {...props} onSuccess={(r: ActionResult) => { const s = r.data?.secret; if (typeof s === "string") setSecret({ value: s, extra: typeof r.data?.extra === "string" ? r.data.extra : undefined }); }} />
      <Dialog open={!!secret} onOpenChange={(o) => !o && setSecret(null)}>
        <DialogContent title={props.secretLabel ?? "Copy this now"} description={props.secretHint ?? "This value is shown only once and cannot be recovered later."}>
          {secret ? <SecretReveal value={secret.value} /> : null}
          {secret?.extra ? <p className="text-xs text-muted-foreground">{secret.extra}</p> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
