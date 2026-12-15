import Link from "next/link";
import { ShieldCheck, FileText, Lock, ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin/compliance", label: "Checklist", icon: ShieldCheck },
  { href: "/admin/compliance/documents", label: "Policy documents", icon: FileText },
  { href: "/admin/compliance/reviews", label: "Course reviews", icon: ClipboardCheck },
  { href: "/admin/compliance/retention", label: "Retention & legal hold", icon: Lock },
];

export function ComplianceTabs({ active }: { active: string }) {
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-muted p-1" aria-label="Compliance sections">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium", active === t.href ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          <t.icon className="h-4 w-4" /> {t.label}
        </Link>
      ))}
    </nav>
  );
}
