import Link from "next/link";
import Image from "next/image";
import { Compass, Home, LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream p-6 text-center">
      <Logo size={56} />
      <div className="relative mt-8 h-40 w-72 overflow-hidden rounded-2xl">
        <Image src="/brand/ssu-iconic-building-wide.webp" alt="" fill sizes="288px" className="object-cover decorative" />
      </div>
      <h1 className="mt-6 font-display text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">This page may have moved. Use the site map to find what you need.</p>
      <div className="mt-6 flex gap-2">
        <Button asChild><Link href="/me"><Home /> Dashboard</Link></Button>
        <Button asChild variant="outline"><Link href="/sitemap"><Compass /> Site map</Link></Button>
        <Button asChild variant="ghost"><Link href="/help"><LifeBuoy /> Help</Link></Button>
      </div>
    </div>
  );
}
