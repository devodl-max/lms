import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** SSU logo + wordmark. Pass the tagline (from getBranding()) to show it under the university name. */
export function Logo({ variant = "dark", size = 40, withText = true, href = "/", className, tagline }: { variant?: "dark" | "light"; size?: number; withText?: boolean; href?: string | null; className?: string; tagline?: string | null }) {
  const inner = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Image src="/brand/ssu-logo.png" alt="Sri Sri University" width={size} height={size} className="rounded-full bg-card object-contain p-[2px] ring-1 ring-gold/50" priority />
      {withText ? (
        <span className="leading-tight">
          <span className={cn("block font-display text-base font-semibold tracking-tight", variant === "light" ? "text-white" : "text-maroon")}>Sri Sri University</span>
          <span className={cn("block text-[11px] font-medium uppercase tracking-[0.18em]", variant === "light" ? "text-gold-light" : "text-maroon", variant === "dark" && tagline && "hidden sm:block")}>Online &amp; Distance Learning</span>
          {tagline ? <span data-testid="brand-tagline" className={cn("block font-display text-[11px] italic", variant === "light" ? "text-white/85" : "text-dusk")}>{tagline}</span> : null}
        </span>
      ) : null}
    </span>
  );
  return href ? <Link href={href} aria-label="SSU Online home">{inner}</Link> : inner;
}

/** The university tagline in display type. Always pass the value from getBranding() — never a literal. */
export function Tagline({ text, className }: { text: string; className?: string }) {
  return <span data-testid="tagline" className={cn("font-display italic tracking-wide", className)}>{text}</span>;
}
