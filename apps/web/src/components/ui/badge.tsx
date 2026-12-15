import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, statusColor, titleCase } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors", {
  variants: {
    variant: {
      default: "border-transparent bg-primary text-primary-foreground",
      gold: "border-transparent bg-gold text-ink",
      secondary: "border-transparent bg-secondary text-secondary-foreground",
      outline: "text-foreground",
      success: "border-transparent bg-green/10 text-green",
      destructive: "border-transparent bg-destructive/10 text-destructive",
      muted: "border-transparent bg-muted text-muted-foreground",
    },
  },
  defaultVariants: { variant: "default" },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

/** Status pill that auto-colours by lifecycle / payment / result status. */
function StatusBadge({ status, className }: { status?: string | null; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", statusColor(status), className)}>{titleCase(status ?? "unknown")}</span>;
}

export { Badge, StatusBadge, badgeVariants };
