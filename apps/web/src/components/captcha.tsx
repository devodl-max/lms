"use client";
import * as React from "react";
import Script from "next/script";
import { ShieldCheck, Loader2, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

const siteKey = process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY ?? "";
const configured = process.env.NEXT_PUBLIC_CAPTCHA_PROVIDER ?? "";
/** Turnstile / hCaptcha when a site key is set; otherwise the built-in check (see lib/captcha.ts). */
const provider = siteKey && (configured === "turnstile" || configured === "hcaptcha") ? configured : "builtin";

type Challenge = { salt: string; challenge: string; signature: string; max: number };
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** Finds the number behind the challenge, in batches so the page stays responsive. */
async function solve(c: Challenge, cancelled: () => boolean): Promise<string | null> {
  const STEP = 400;
  for (let from = 0; from <= c.max; from += STEP) {
    if (cancelled()) return null;
    const hits = await Promise.all(Array.from({ length: STEP }, async (_, i) => (hex(await crypto.subtle.digest("SHA-256", enc.encode(`${c.salt}${from + i}`))) === c.challenge ? from + i : -1)));
    const n = hits.find((x) => x >= 0);
    if (n !== undefined) return btoa(JSON.stringify({ salt: c.salt, challenge: c.challenge, signature: c.signature, number: n }));
  }
  return null;
}

/**
 * CAPTCHA. Each solution works once, so pass `renew` (the form's action state): after a failed submit the check
 * quietly solves a fresh challenge and the person can simply try again.
 */
export function Captcha({ onToken, className, renew }: { onToken: (token: string | null) => void; className?: string; renew?: unknown }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [state, setState] = React.useState<"idle" | "busy" | "ok" | "error">("idle");
  const run = React.useRef(0);
  const box = React.useRef<HTMLInputElement>(null);

  const start = React.useCallback(async () => {
    const id = ++run.current;
    setState("busy");
    onToken(null);
    try {
      const res = await fetch("/api/captcha", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const token = await solve((await res.json()) as Challenge, () => run.current !== id);
      if (run.current !== id) return;
      if (!token) throw new Error();
      onToken(token);
      setState("ok");
    } catch {
      if (run.current === id) setState("error");
    }
  }, [onToken]);

  // Ticked before the page finished loading (slow network): the browser kept the tick but React missed the click.
  React.useEffect(() => {
    if (provider === "builtin" && box.current?.checked && run.current === 0) void start();
  }, [start]);

  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (provider === "builtin") { if (run.current > 0) void start(); return; }
    const w = window as unknown as { turnstile?: { reset: () => void }; hcaptcha?: { reset: () => void } };
    onToken(null);
    (w.turnstile ?? w.hcaptcha)?.reset();
  }, [renew]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (provider === "builtin" || !ref.current) return;
    const w = window as unknown as Record<string, { render: (el: HTMLElement, o: Record<string, unknown>) => void } | undefined>;
    const t = setInterval(() => {
      const api = w[provider];
      if (!api) return;
      api.render(ref.current!, { sitekey: siteKey, callback: onToken, "expired-callback": () => onToken(null) });
      clearInterval(t);
    }, 200);
    return () => clearInterval(t);
  }, [onToken]);

  if (provider !== "builtin") {
    return (
      <div className={className}>
        <Script src={provider === "turnstile" ? "https://challenges.cloudflare.com/turnstile/v0/api.js" : "https://js.hcaptcha.com/1/api.js?render=explicit"} strategy="afterInteractive" />
        <div ref={ref} />
      </div>
    );
  }
  return (
    <label className={cn("flex cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-sm", className)} data-testid="captcha" data-state={state}>
      <input ref={box} type="checkbox" className="h-5 w-5 accent-[var(--ssu-maroon)]" checked={state === "busy" || state === "ok"}
        onChange={(e) => { if (e.target.checked) void start(); else { run.current++; run.current = 0; setState("idle"); onToken(null); } }} />
      <span className="flex-1" aria-live="polite">{state === "busy" ? "Checking…" : state === "error" ? "Check failed. Tick again to retry." : "I'm not a robot"}</span>
      {state === "busy" ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden /> : state === "error" ? <RotateCcw className="h-5 w-5 text-destructive" aria-hidden /> : <ShieldCheck className={cn("h-5 w-5", state === "ok" ? "text-green" : "text-muted-foreground")} aria-hidden />}
    </label>
  );
}
