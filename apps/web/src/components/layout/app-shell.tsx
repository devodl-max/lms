"use client";
import * as React from "react";
import { ThemeSwitch } from "@/components/theme-switch";
import { IdleGuard } from "./idle-guard";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, LogOut, ChevronDown, Bell, Wifi, WifiOff, UserCircle2, ShieldCheck } from "lucide-react";
import { cn, ROLE_LABEL, ROLE_HOME } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, TooltipProvider, Switch } from "@/components/ui/primitives";
import { NAV, COMMON_BOTTOM } from "./nav-config";
import { createClient } from "@/lib/supabase/client";
import type { SessionUser } from "@/lib/supabase/server";

export function AppShell({ user, role, unread = 0, tagline, idleMinutes = 240, children }: { user: SessionUser; role: string; unread?: number; tagline?: string; idleMinutes?: number; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [lowBw, setLowBw] = React.useState(user.low_bandwidth);
  const groups = NAV[role] ?? NAV.student;
  const otherRoles = user.roles.filter((r) => r !== role && r !== "applicant");

  React.useEffect(() => {
    document.documentElement.dataset.lowbw = lowBw ? "1" : "0";
  }, [lowBw]);
  React.useEffect(() => setOpen(false), [pathname]);
  React.useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  async function toggleLowBw(v: boolean) {
    setLowBw(v);
    await createClient().from("profiles").update({ low_bandwidth: v }).eq("id", user.id);
  }
  async function signOut(reason?: string) {
    // Leave the workspace whatever happens to the request (offline, server error): never strand a user signed in on screen.
    try { await fetch("/auth/signout", { method: "POST", redirect: "manual" }); } catch { /* still leave */ }
    try { navigator.serviceWorker?.controller?.postMessage("ssu:signout"); } catch { /* forget anything personal on shared devices */ }
    window.location.assign(reason ? `/login?reason=${reason}` : "/login"); // full load: drops client caches too
  }
  const idleOut = React.useCallback(() => void signOut("idle"), []); // eslint-disable-line react-hooks/exhaustive-deps

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="px-4 py-4">
        <Logo variant="light" size={40} href={ROLE_HOME[role] ?? "/me"} tagline={tagline} />
      </div>
      <div className="mx-4 ssu-gold-line" />
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {groups.map((g, gi) => (
          <div key={gi} className="mb-3">
            {g.title ? <div className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-light">{g.title}</div> : null}
            {g.items.map((it) => {
              const active = pathname === it.href || (it.href !== ROLE_HOME[role] && pathname.startsWith(it.href + "/")) || (it.href === pathname);
              return (
                <Link key={it.href} href={it.href} {...(it.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})} className={cn("group mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors", active ? "bg-white/15 text-white shadow-inner" : "text-white/80 hover:bg-white/10 hover:text-white")}>
                  <it.icon className={cn("h-[18px] w-[18px]", active ? "text-gold-light" : "text-white/70 group-hover:text-gold-light")} />
                  <span className="truncate">{it.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
        <div className="mb-3">
          {COMMON_BOTTOM.map((it) => (
            <Link key={it.href} href={it.href} className={cn("mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white", pathname === it.href && "bg-white/15 text-white")}>
              <it.icon className="h-[18px] w-[18px] text-white/70" />
              <span className="flex-1 truncate">{it.label}</span>
              {it.badgeKey === "notifications" && unread > 0 ? <span className="rounded-full bg-gold px-1.5 text-[10px] font-bold text-ink">{unread}</span> : null}
            </Link>
          ))}
        </div>
      </div>
      <div className="space-y-2 border-t border-white/10 p-3">
        <ThemeSwitch className="flex w-full border-white/20 bg-white/10 [&_button]:flex-1 [&_button]:justify-center [&_button[aria-checked=false]]:text-white/85 [&_button[aria-checked=false]:hover]:bg-white/10" />
        <div className="flex items-center justify-between rounded-lg bg-white/10 px-3 py-2 text-xs text-white/90">
          <span className="flex items-center gap-2">{lowBw ? <WifiOff className="h-4 w-4 text-gold-light" /> : <Wifi className="h-4 w-4 text-gold-light" />} Low-bandwidth mode</span>
          <Switch checked={lowBw} onCheckedChange={toggleLowBw} aria-label="Toggle low bandwidth mode" />
        </div>
      </div>
    </nav>
  );

  return (
    <TooltipProvider>
      <a href="#main" className="sr-only z-[200] rounded-lg bg-card px-4 py-2 font-semibold text-foreground shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to main content</a>
      <IdleGuard minutes={idleMinutes} onTimeout={idleOut} />
      <div className="flex min-h-screen">
        {/* Desktop sidebar */}
        <aside className="ssu-gradient sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebar}</aside>
        {/* Mobile drawer */}
        {open ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
            <aside className="ssu-gradient absolute left-0 top-0 h-full w-72 shadow-2xl animate-in slide-in-from-left">{sidebar}</aside>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu />
            </Button>
            <div className="hidden text-sm text-muted-foreground sm:block">
              <span className="font-semibold text-foreground">{ROLE_LABEL[role] ?? role}</span> workspace
            </div>
            <div className="ml-auto flex items-center gap-1">
              <Button asChild variant="ghost" size="icon" aria-label="Notifications">
                <Link href="/me/notifications" className="relative">
                  <Bell />
                  {unread > 0 ? <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-gold ring-2 ring-card" /> : null}
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-muted">
                    <Avatar src={user.photo_url} name={user.full_name} size="sm" />
                    <span className="hidden max-w-[140px] truncate text-sm font-medium sm:block">{user.full_name || user.email}</span>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
                  <DropdownMenuItem asChild><Link href="/me/profile"><UserCircle2 /> My profile</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/me/security"><ShieldCheck /> Security &amp; MFA</Link></DropdownMenuItem>
                  {otherRoles.length ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
                      {otherRoles.map((r) => (
                        <DropdownMenuItem key={r} asChild><Link href={ROLE_HOME[r]}>{ROLE_LABEL[r]}</Link></DropdownMenuItem>
                      ))}
                    </>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void signOut()} className="text-destructive"><LogOut /> Sign out</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none md:p-6 lg:p-8">{children}</main>
          <footer className="px-6 py-3 text-center text-[11px] text-muted-foreground">
            © {new Date().getFullYear()} Sri Sri University, Cuttack{tagline ? <> · <span className="font-display italic">{tagline}</span></> : null} · <Link href="/sitemap" className="underline">Site map</Link> · <Link href="/privacy" className="underline">Privacy</Link> · <Link href="/server-location" className="underline">Data location</Link> · <Link href="/status" className="underline">Status</Link>
          </footer>
        </div>
      </div>
    </TooltipProvider>
  );
}
          
