"use client";
import * as React from "react";
import Script from "next/script";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * CAPTCHA widget. Renders Cloudflare Turnstile or hCaptcha when configured; otherwise a mock
 * "I'm not a robot" check that issues a token so flows are testable without credentials.
 */
export function Captcha({ onToken, className }: { onToken: (token: string | null) => void; className?: string }) {
  const provider = process.env.NEXT_PUBLIC_CAPTCHA_PROVIDER ?? "mock";
  const siteKey = process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY ?? "";
  const ref = React.useRef<HTMLDivElement>(null);
  const [checked, setChecked] = React.useState(false);

  React.useEffect(() => {
    if (provider === "mock" || !ref.current) return;
    const w = window as unknown as { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => void }; hcaptcha?: { render: (el: HTMLElement, o: Record<string, unknown>) => void } };
    const t = setInterval(() => {
      if (provider === "turnstile" && w.turnstile) { w.turnstile.render(ref.current!, { sitekey: siteKey, callback: onToken, "expired-callback": () => onToken(null) }); clearInterval(t); }
      if (provider === "hcaptcha" && w.hcaptcha) { w.hcaptcha.render(ref.current!, { sitekey: siteKey, callback: onToken, "expired-callback": () => onToken(null) }); clearInterval(t); }
    }, 200);
    return () => clearInterval(t);
  }, [provider, siteKey, onToken]);

  if (provider === "mock") {
    return (
      <label className={cn("flex cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-sm", className)}>
        <input
          type="checkbox"
          className="h-5 w-5 accent-[#9a3b2e]"
          checked={checked}
          onChange={(e) => {
            setChecked(e.target.checked);
            onToken(e.target.checked ? "mock-captcha-" + Date.now() : null);
          }}
        />
        <span className="flex-1">I&apos;m not a robot</span>
        <ShieldCheck className="h-5 w-5 text-green" />
        <span className="text-[10px] text-muted-foreground">CAPTCHA (mock)</span>
      </label>
    );
  }
  return (
    <div className={className}>
      {provider === "turnstile" ? <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" /> : <Script src="https://js.hcaptcha.com/1/api.js?render=explicit" strategy="afterInteractive" />}
      <div ref={ref} />
    </div>
  );
}
