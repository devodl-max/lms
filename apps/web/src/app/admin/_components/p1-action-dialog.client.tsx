"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { type LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { Field, Textarea, Input, Select } from "@/components/ui/input";

export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export type DialogField =
  | { name: string; label: string; type?: "text" | "number" | "date" | "datetime-local" | "time" | "email"; required?: boolean; placeholder?: string; defaultValue?: string | number; hint?: string }
  | { name: string; label: string; type: "textarea"; required?: boolean; placeholder?: string; defaultValue?: string; hint?: string }
  | { name: string; label: string; type: "select"; required?: boolean; options: { value: string; label: string }[]; defaultValue?: string; hint?: string };

/**
 * Button that opens a confirm dialog (optionally with fields such as a reason/remark),
 * then invokes a server action and toasts the result. Refreshes the route on success.
 */
export function ActionDialog({
  label, title, description, fields = [], confirmLabel = "Confirm", variant = "outline", size = "sm", icon: Icon, action, onDone, disabled, className, children,
}: {
  label: React.ReactNode;
  title: string;
  description?: string;
  fields?: DialogField[];
  confirmLabel?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  icon?: React.ReactNode;
  action: (values: Record<string, string>) => Promise<ActionResult>;
  onDone?: (res: ActionResult) => void;
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const values: Record<string, string> = {};
    fd.forEach((v, k) => { values[k] = String(v); });
    setBusy(true);
    try {
      const res = await action(values);
      if (res.ok) {
        toast.success(res.message ?? "Done");
        setOpen(false);
        router.refresh();
      } else toast.error(res.error);
      onDone?.(res);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)} disabled={disabled} className={className} aria-label={label === "" && typeof title === "string" ? title : undefined}>
        {Icon ?? null}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={title} description={description}>
          <form onSubmit={submit} className="space-y-3">
            {children}
            {fields.map((f) => (
              <Field key={f.name} label={f.label} required={f.required} hint={f.hint}>
                {f.type === "textarea" ? (
                  <Textarea name={f.name} required={f.required} placeholder={f.placeholder} defaultValue={f.defaultValue} />
                ) : f.type === "select" ? (
                  <Select name={f.name} required={f.required} defaultValue={f.defaultValue}>
                    {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </Select>
                ) : (
                  <Input name={f.name} type={f.type ?? "text"} required={f.required} placeholder={f.placeholder} defaultValue={f.defaultValue} step={f.type === "number" ? "any" : undefined} />
                )}
              </Field>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" loading={busy} variant={variant === "destructive" ? "destructive" : "default"}>{confirmLabel}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Plain button that calls a server action immediately (no dialog) and toasts. */
export function ActionButton({ label, action, variant = "outline", size = "sm", icon: Icon, disabled, className, onDone }: {
  label: React.ReactNode; action: () => Promise<ActionResult>; variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; icon?: React.ReactNode; disabled?: boolean; className?: string; onDone?: (res: ActionResult) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const router = useRouter();
  async function go() {
    setBusy(true);
    try {
      const res = await action();
      if (res.ok) { toast.success(res.message ?? "Done"); router.refresh(); } else toast.error(res.error);
      onDone?.(res);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button type="button" variant={variant} size={size} onClick={go} loading={busy} disabled={disabled} className={className}>
      {Icon && !busy ? Icon : null}
      {label}
    </Button>
  );
}
