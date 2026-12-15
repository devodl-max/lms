"use client";
import * as React from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { cn } from "@/lib/utils";

export type ThemeChoice = "light" | "dark" | "system";
const KEY = "ssu-theme";

/** Runs before paint (inline in <head>) so the page never flashes the wrong theme. Light unless chosen otherwise. */
export const THEME_BOOT = `(function(){try{var c=localStorage.getItem("${KEY}")||"light";var d=c==="dark"||(c==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){document.documentElement.dataset.theme="light";}})();`;

function apply(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

/**
 * Keeps <html data-theme> in step with the stored choice after hydration. If React ever regenerates the root
 * (hydration recovery), the attribute set by the boot script would be lost; this restores it.
 */
export function ThemeSync() {
  React.useEffect(() => {
    const read = (): ThemeChoice => { try { return (localStorage.getItem(KEY) as ThemeChoice) || "light"; } catch { return "light"; } };
    apply(read());
    const obs = new MutationObserver(() => { if (!document.documentElement.dataset.theme) apply(read()); });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return null;
}

/** Light / Dark / System segmented control. The choice is remembered in this browser. */
export function ThemeSwitch({ className }: { className?: string }) {
  const [choice, setChoice] = React.useState<ThemeChoice>("light");
  React.useEffect(() => {
    try { setChoice((localStorage.getItem(KEY) as ThemeChoice) || "light"); } catch { /* private mode */ }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { try { if ((localStorage.getItem(KEY) || "light") === "system") apply("system"); } catch { /* ignore */ } };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const pick = (c: ThemeChoice) => {
    setChoice(c);
    try { localStorage.setItem(KEY, c); } catch { /* private mode: still applies for this page */ }
    apply(c);
  };
  const opts: { v: ThemeChoice; label: string; icon: React.ElementType }[] = [
    { v: "light", label: "Light", icon: Sun },
    { v: "dark", label: "Dark", icon: Moon },
    { v: "system", label: "System", icon: Monitor },
  ];
  return (
    <div role="radiogroup" aria-label="Appearance" className={cn("inline-flex rounded-lg border bg-card p-0.5", className)}>
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={choice === o.v} onClick={() => pick(o.v)} title={o.label}
          className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium", choice === o.v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
          <o.icon className="h-3.5 w-3.5" aria-hidden /> {o.label}
        </button>
      ))}
    </div>
  );
}
