import Link from "next/link";
import type { Metadata } from "next";
import { Map, Globe, UserCircle2, FileText, ShieldCheck, Activity, LifeBuoy, Wallet, ClipboardList, Search, type LucideIcon } from "lucide-react";
import { PublicShell, PublicHero } from "@/components/layout/public-shell";
import { NAV, COMMON_BOTTOM } from "@/components/layout/nav-config";
import { ROLE_LABEL } from "@/lib/utils";
import { ADMISSIONS_ENABLED } from "@/lib/features";

export const metadata: Metadata = { title: "Site map" };

const PUBLIC: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Home", href: "/", icon: Globe },
  ...(ADMISSIONS_ENABLED
    ? [
        { label: "Apply online", href: "/apply", icon: FileText },
        { label: "Resume application", href: "/apply/resume", icon: FileText },
        { label: "Track application", href: "/apply/status", icon: Search },
        { label: "Applicant portal", href: "/applicant", icon: ClipboardList },
      ]
    : []),
  { label: "Sign in", href: "/login", icon: UserCircle2 },
  { label: "Forgot password", href: "/forgot-password", icon: ShieldCheck },
  { label: "Help centre & study flow", href: "/help", icon: LifeBuoy },
  { label: "Verify a certificate", href: "/verify", icon: ShieldCheck },
  { label: "System status", href: "/status", icon: Activity },
  { label: "Privacy policy", href: "/privacy", icon: ShieldCheck },
  { label: "Server location", href: "/server-location", icon: Globe },
  { label: "Compliance documents", href: "/policies", icon: FileText },
];
const ACCOUNT: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "My profile", href: "/me/profile", icon: UserCircle2 },
  { label: "Security & MFA", href: "/me/security", icon: ShieldCheck },
  { label: "Notifications", href: "/me/notifications", icon: LifeBuoy },
  { label: "Download my data", href: "/api/me/export", icon: Wallet },
];

function Group({ title, icon: Icon, items, tone = "maroon" }: { title: string; icon: LucideIcon; items: { label: string; href: string; icon: LucideIcon }[]; tone?: "maroon" | "gold" | "green" }) {
  const head = { maroon: "ssu-gradient text-white", gold: "bg-gold text-ink", green: "bg-green text-white" }[tone];
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className={`flex items-center gap-2 px-4 py-3 font-semibold ${head}`}><Icon className="h-5 w-5" /> {title}<span className="ml-auto rounded-full bg-white/20 px-2 text-xs">{items.length}</span></div>
      <ul className="grid gap-1 p-3 sm:grid-cols-2">
        {items.map((it) => (
          <li key={it.href}>
            <Link href={it.href} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted"><it.icon className="h-4 w-4 text-primary" /><span className="truncate">{it.label}</span><span className="ml-auto truncate font-mono text-[10px] text-muted-foreground">{it.href}</span></Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Visual site map: every route for every role, generated from the nav config so it never drifts. */
export default function SitemapPage() {
  const roles = Object.keys(NAV);
  const icons: Record<string, LucideIcon> = { student: UserCircle2, faculty: FileText, admin: ShieldCheck, mentor: LifeBuoy, evaluator: ClipboardList, proctor: Activity };
  return (
    <PublicShell wide>
      <PublicHero title="Site map" subtitle="Everything on the portal, grouped by who uses it." icon={Map} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Group title={ADMISSIONS_ENABLED ? "Public & admissions" : "Public"} icon={Globe} items={PUBLIC} tone="gold" />
        <Group title="Your account (all roles)" icon={UserCircle2} items={[...ACCOUNT, ...COMMON_BOTTOM]} tone="green" />
        {roles.map((r) => (
          <Group key={r} title={`${ROLE_LABEL[r] ?? r} workspace`} icon={icons[r] ?? Map} items={NAV[r].flatMap((g) => g.items)} />
        ))}
      </div>
    </PublicShell>
  );
}
