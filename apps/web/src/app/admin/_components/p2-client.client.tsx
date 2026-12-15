"use client";
import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Copy, Check, type LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger, DialogClose } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export type ActionResult = { ok: boolean; message?: string; data?: Record<string, unknown> };

/** Button that invokes a (pre-bound) server action, toasts the result and refreshes. */
export function ActionButton({ action, children, confirm, icon: Icon, onDone, refresh = true, ...btn }: { action: () => Promise<ActionResult>; children?: React.ReactNode; confirm?: string; icon?: React.ReactNode; onDone?: (r: ActionResult) => void; refresh?: boolean } & Omit<ButtonProps, "onClick">) {
  const [pending, start] = React.useTransition();
  const router = useRouter();
  return (
    <Button
      {...btn}
      loading={pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          try {
            const r = await action();
            if (r.ok) toast.success(r.message ?? "Done"); else toast.error(r.message ?? "Failed");
            onDone?.(r);
            if (r.ok && refresh) router.refresh();
          } catch (e) {
            toast.error((e as Error).message);
          }
        });
      }}
    >
      {Icon && !pending ? Icon : null}
      {children}
    </Button>
  );
}

/** Dialog wrapping a form that posts to a server action taking FormData. */
export function ActionDialog({ title, description, trigger, action, children, submitLabel = "Save", wide, variant, onSuccess, resetOnSuccess = true }: { title: string; description?: string; trigger: React.ReactNode; action: (fd: FormData) => Promise<ActionResult>; children: React.ReactNode; submitLabel?: string; wide?: boolean; variant?: ButtonProps["variant"]; onSuccess?: (r: ActionResult) => void; resetOnSuccess?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [pending, start] = React.useTransition();
  const router = useRouter();
  const formRef = React.useRef<HTMLFormElement>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description} wide={wide}>
        <form
          ref={formRef}
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              try {
                const r = await action(fd);
                if (r.ok) {
                  toast.success(r.message ?? "Saved");
                  onSuccess?.(r);
                  if (resetOnSuccess) formRef.current?.reset();
                  setOpen(false);
                  router.refresh();
                } else toast.error(r.message ?? "Failed");
              } catch (err) {
                toast.error((err as Error).message);
              }
            });
          }}
        >
          {children}
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
            <Button type="submit" loading={pending} variant={variant}>{submitLabel}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Inline form (no dialog) posting to a FormData server action. */
export function ActionForm({ action, children, submitLabel = "Save", className, variant }: { action: (fd: FormData) => Promise<ActionResult>; children: React.ReactNode; submitLabel?: string; className?: string; variant?: ButtonProps["variant"] }) {
  const [pending, start] = React.useTransition();
  const router = useRouter();
  return (
    <form
      className={cn("space-y-4", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          try {
            const r = await action(fd);
            if (r.ok) { toast.success(r.message ?? "Saved"); router.refresh(); } else toast.error(r.message ?? "Failed");
          } catch (err) { toast.error((err as Error).message); }
        });
      }}
    >
      {children}
      <div className="flex justify-end"><Button type="submit" loading={pending} variant={variant}>{submitLabel}</Button></div>
    </form>
  );
}

/** Pagination links that preserve the current search params. */
export function Pager({ page, pageSize, total }: { page: number; pageSize: number; total: number }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams(sp.toString());
    q.set("page", String(p));
    return `${pathname}?${q.toString()}`;
  };
  if (total <= pageSize) return <div className="mt-3 text-xs text-muted-foreground">{total} record{total === 1 ? "" : "s"}</div>;
  return (
    <div className="mt-3 flex items-center justify-between text-sm">
      <span className="text-xs text-muted-foreground">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span>
      <div className="flex items-center gap-1">
        <Button asChild variant="outline" size="icon-sm" disabled={page <= 1} aria-label="Previous page"><Link href={href(Math.max(1, page - 1))} aria-disabled={page <= 1} className={page <= 1 ? "pointer-events-none opacity-50" : ""}><ChevronLeft /></Link></Button>
        <span className="px-2 text-xs">Page {page} / {pages}</span>
        <Button asChild variant="outline" size="icon-sm" aria-label="Next page"><Link href={href(Math.min(pages, page + 1))} className={page >= pages ? "pointer-events-none opacity-50" : ""}><ChevronRight /></Link></Button>
      </div>
    </div>
  );
}

/** GET filter bar; fields submit to the same path. Resets page. */
export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  const pathname = usePathname();
  return (
    <form method="get" action={pathname} className={cn("mb-4 flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3", className)}>
      {children}
      <Button type="submit" size="sm" variant="secondary">Apply</Button>
      <Button asChild size="sm" variant="ghost"><Link href={pathname}>Reset</Link></Button>
    </form>
  );
}

/** Bulk-select context: wraps a table so row checkboxes and a bulk action bar share state. */
const SelCtx = React.createContext<{ sel: Set<string>; toggle: (id: string) => void; setAll: (ids: string[], on: boolean) => void } | null>(null);
export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setAll = (ids: string[], on: boolean) => setSel((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  return <SelCtx.Provider value={{ sel, toggle, setAll }}>{children}</SelCtx.Provider>;
}
export function useSelection() {
  const c = React.useContext(SelCtx);
  if (!c) throw new Error("useSelection outside SelectionProvider");
  return c;
}
export function RowCheck({ id }: { id: string }) {
  const { sel, toggle } = useSelection();
  return <input type="checkbox" className="h-4 w-4 accent-[var(--ssu-maroon)]" checked={sel.has(id)} onChange={() => toggle(id)} aria-label="Select row" />;
}
export function HeadCheck({ ids }: { ids: string[] }) {
  const { sel, setAll } = useSelection();
  const all = ids.length > 0 && ids.every((i) => sel.has(i));
  return <input type="checkbox" className="h-4 w-4 accent-[var(--ssu-maroon)]" checked={all} onChange={(e) => setAll(ids, e.target.checked)} aria-label="Select all" />;
}
/** Bulk action button that passes the selected ids to a server action. */
export function BulkButton({ action, children, confirm, ...btn }: { action: (ids: string[]) => Promise<ActionResult>; children: React.ReactNode; confirm?: string } & Omit<ButtonProps, "onClick">) {
  const { sel, setAll } = useSelection();
  const ids = Array.from(sel);
  return (
    <ActionButton {...btn} disabled={ids.length === 0 || btn.disabled} confirm={confirm} action={() => action(ids)} onDone={(r) => { if (r.ok) setAll(ids, false); }}>
      {children} {ids.length ? `(${ids.length})` : ""}
    </ActionButton>
  );
}

/** Reveal-once secret with copy button (API keys, reset links, temp passwords). */
export function SecretReveal({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2 font-mono text-xs break-all">
      <span className="flex-1">{value}</span>
      <Button type="button" size="sm" variant="outline" aria-label={label} onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

/** Small JSON viewer for drawers. */
export function JsonBlock({ value }: { value: unknown }) {
  return <pre className="max-h-72 overflow-auto rounded-lg bg-ink/95 p-3 text-[11px] leading-relaxed text-white/90">{JSON.stringify(value ?? {}, null, 2)}</pre>;
}
